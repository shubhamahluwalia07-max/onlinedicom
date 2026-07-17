import React, { useState, useRef } from 'react';
import { Upload, FolderOpen, AlertCircle, CheckCircle2 } from 'lucide-react';
import cornerstoneDICOMImageLoader from '@cornerstonejs/dicom-image-loader';
import dicomParser from 'dicom-parser';

interface DICOMUploadProps {
  onUploadComplete: (
    imageIds: string[],
    metadata: {
      patientName?: string;
      patientId?: string;
      studyDescription?: string;
      seriesDescription?: string;
      numSlices: number;
    }
  ) => void;
}

interface DicomSliceInfo {
  imageId: string;
  instanceNumber: number;
  zCoordinate: number;
}

interface SeriesGroup {
  seriesInstanceUID: string;
  seriesDescription: string;
  seriesNumber: string;
  modality: string;
  patientName: string;
  patientId: string;
  studyDescription: string;
  slices: DicomSliceInfo[];
}

export const DICOMUpload: React.FC<DICOMUploadProps> = ({ onUploadComplete }) => {
  const [isDragOver, setIsDragOver] = useState(false);
  const [loading, setLoading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);
  
  // Selection screen states
  const [seriesGroups, setSeriesGroups] = useState<SeriesGroup[]>([]);
  const [selectedSeriesUIDs, setSelectedSeriesUIDs] = useState<string[]>([]);
  
  const fileInputRef = useRef<HTMLInputElement>(null);
  const folderInputRef = useRef<HTMLInputElement>(null);

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragOver(true);
  };

  const handleDragLeave = () => {
    setIsDragOver(false);
  };

  const processFiles = async (fileList: FileList | File[]) => {
    setLoading(true);
    setProgress(0);
    setError(null);
    setSeriesGroups([]);
    setSelectedSeriesUIDs([]);
    
    // Filter only files
    const files = Array.from(fileList).filter(
      (file) => file.name.endsWith('.dcm') || file.size > 1000
    );

    if (files.length === 0) {
      setError('No valid DICOM files found in selection.');
      setLoading(false);
      return;
    }

    const groups: { [uid: string]: SeriesGroup } = {};
    const totalFiles = files.length;

    try {
      for (let i = 0; i < totalFiles; i++) {
        const file = files[i];
        
        // Add file to cornerstone's local file manager and get imageId
        const imageId = cornerstoneDICOMImageLoader.wadouri.fileManager.add(file);

        // Read metadata using dicom-parser
        try {
          const arrayBuffer = await file.arrayBuffer();
          const byteArray = new Uint8Array(arrayBuffer);
          const dataSet = dicomParser.parseDicom(byteArray);

          const seriesInstanceUID = dataSet.string('x0020000e') || 'unknown-series';
          const seriesDescription = dataSet.string('x0008103e') || 'No Description';
          const seriesNumber = dataSet.string('x00200011') || 'N/A';
          const modality = dataSet.string('x00080060') || 'OT';
          const patientName = dataSet.string('x00100010') || 'Anonymous';
          const patientId = dataSet.string('x00100020') || 'Unknown ID';
          const studyDescription = dataSet.string('x00081030') || 'N/A';

          // Instance number for sorting
          const instanceNumberStr = dataSet.string('x00200013');
          const instanceNumber = instanceNumberStr ? parseInt(instanceNumberStr, 10) : i;

          // Image Position Patient (0020, 0032) -> X\Y\Z
          const imagePositionPatientStr = dataSet.string('x00200032');
          let zCoordinate = instanceNumber;
          if (imagePositionPatientStr) {
            const coords = imagePositionPatientStr.split('\\').map(Number);
            if (coords.length === 3) {
              zCoordinate = coords[2];
            }
          }

          // Pre-populate Cornerstone's dataset cache for local file metadata resolution
          const uri = imageId.substring(imageId.indexOf(':') + 1);
          cornerstoneDICOMImageLoader.wadouri.dataSetCacheManager.update(uri, dataSet);
          cornerstoneDICOMImageLoader.wadouri.dataSetCacheManager.update(imageId, dataSet);

          if (!groups[seriesInstanceUID]) {
            groups[seriesInstanceUID] = {
              seriesInstanceUID,
              seriesDescription,
              seriesNumber,
              modality,
              patientName,
              patientId,
              studyDescription,
              slices: []
            };
          }

          groups[seriesInstanceUID].slices.push({
            imageId,
            instanceNumber,
            zCoordinate
          });
        } catch (e) {
          console.warn(`Could not parse metadata for file ${file.name}, using fallback group:`, e);
          const fallbackUID = 'fallback-series';
          if (!groups[fallbackUID]) {
            groups[fallbackUID] = {
              seriesInstanceUID: fallbackUID,
              seriesDescription: 'Unparsed DICOM Files',
              seriesNumber: 'N/A',
              modality: 'OT',
              patientName: 'Anonymous',
              patientId: 'Unknown ID',
              studyDescription: 'N/A',
              slices: []
            };
          }
          groups[fallbackUID].slices.push({
            imageId,
            instanceNumber: i,
            zCoordinate: i
          });
        }

        // Update progress
        setProgress(Math.round(((i + 1) / totalFiles) * 100));
      }

      const groupsArray = Object.values(groups);

      // Sort slices within each series group
      groupsArray.forEach((group) => {
        group.slices.sort((a, b) => {
          if (a.zCoordinate !== b.zCoordinate) {
            return a.zCoordinate - b.zCoordinate;
          }
          return a.instanceNumber - b.instanceNumber;
        });
      });

      if (groupsArray.length === 0) {
        setError('No valid series groups could be reconstructed.');
        setLoading(false);
        return;
      }

      setSeriesGroups(groupsArray);

      // If only one series exists, load it immediately
      if (groupsArray.length === 1) {
        const singleGroup = groupsArray[0];
        onUploadComplete(
          singleGroup.slices.map((s) => s.imageId),
          {
            patientName: singleGroup.patientName,
            patientId: singleGroup.patientId,
            studyDescription: singleGroup.studyDescription,
            seriesDescription: singleGroup.seriesDescription,
            numSlices: singleGroup.slices.length,
          }
        );
      } else {
        // Find series with the most slices and select it by default
        const mainSeries = groupsArray.reduce((max, g) =>
          g.slices.length > max.slices.length ? g : max
        );
        setSelectedSeriesUIDs([mainSeries.seriesInstanceUID]);
      }
    } catch (err: any) {
      console.error(err);
      setError(err?.message || 'An error occurred while processing the DICOM files.');
    } finally {
      setLoading(false);
    }
  };

  const handleCheckboxChange = (uid: string) => {
    setSelectedSeriesUIDs((prev) =>
      prev.includes(uid) ? prev.filter((id) => id !== uid) : [...prev, uid]
    );
  };

  const handleSelectAll = () => {
    if (selectedSeriesUIDs.length === seriesGroups.length) {
      setSelectedSeriesUIDs([]);
    } else {
      setSelectedSeriesUIDs(seriesGroups.map((g) => g.seriesInstanceUID));
    }
  };

  const handleLoadSelected = () => {
    if (selectedSeriesUIDs.length === 0) return;

    const selectedGroups = seriesGroups.filter((g) =>
      selectedSeriesUIDs.includes(g.seriesInstanceUID)
    );

    const mergedSlices: DicomSliceInfo[] = [];
    selectedGroups.forEach((g) => {
      mergedSlices.push(...g.slices);
    });

    // Re-sort all selected slices by spatial coordinate
    mergedSlices.sort((a, b) => {
      if (a.zCoordinate !== b.zCoordinate) {
        return a.zCoordinate - b.zCoordinate;
      }
      return a.instanceNumber - b.instanceNumber;
    });

    const firstGroup = selectedGroups[0];
    const combinedDescriptions = selectedGroups
      .map((g) => `[${g.modality}] ${g.seriesDescription}`)
      .join(' + ');

    onUploadComplete(
      mergedSlices.map((s) => s.imageId),
      {
        patientName: firstGroup.patientName,
        patientId: firstGroup.patientId,
        studyDescription: firstGroup.studyDescription,
        seriesDescription: combinedDescriptions,
        numSlices: mergedSlices.length,
      }
    );
  };

  const getModalityBadgeStyle = (modality: string) => {
    const norm = modality.toUpperCase().trim();
    if (norm === 'CT') {
      return 'bg-blue-500/10 text-blue-400 border-blue-500/20';
    } else if (norm === 'MR') {
      return 'bg-purple-500/10 text-purple-400 border-purple-500/20';
    } else if (norm.includes('US')) {
      return 'bg-teal-500/10 text-teal-400 border-teal-500/20';
    } else if (norm === 'DX' || norm === 'CR' || norm === 'PX') {
      return 'bg-amber-500/10 text-amber-400 border-amber-500/20';
    } else if (norm === 'NM' || norm === 'PT') {
      return 'bg-rose-500/10 text-rose-400 border-rose-500/20';
    }
    return 'bg-slate-500/10 text-slate-400 border-slate-500/20';
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragOver(false);
    if (e.dataTransfer.files) {
      processFiles(e.dataTransfer.files);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files) {
      processFiles(e.target.files);
    }
  };

  // Render the selection screen if multiple series are loaded
  if (seriesGroups.length > 1) {
    const selectedSlicesCount = seriesGroups
      .filter((g) => selectedSeriesUIDs.includes(g.seriesInstanceUID))
      .reduce((sum, g) => sum + g.slices.length, 0);

    const firstGroup = seriesGroups[0];

    return (
      <div className="w-full max-w-4xl bg-slate-900/60 backdrop-blur-md border border-slate-800 rounded-2xl p-8 flex flex-col space-y-6 shadow-2xl">
        <div className="flex flex-col space-y-2 border-b border-slate-850 pb-6">
          <div className="flex items-center gap-2 text-violet-400 text-xs font-semibold uppercase tracking-wider">
            <CheckCircle2 className="w-4 h-4" />
            Radiology Study Loaded
          </div>
          <h2 className="text-2xl font-bold text-slate-100">Select Series to Load</h2>
          <p className="text-sm text-slate-400">
            Detected multiple scan series / modalities in this folder. Select the ones you want to render in 3D MPR.
          </p>
        </div>

        {/* Patient and Study Banner Info */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 bg-slate-950/40 p-4 rounded-xl border border-slate-800 text-xs leading-relaxed">
          <div>
            <span className="text-slate-500 block font-medium">PATIENT NAME</span>
            <span className="text-slate-200 font-semibold">{firstGroup.patientName}</span>
          </div>
          <div>
            <span className="text-slate-500 block font-medium">PATIENT ID</span>
            <span className="text-slate-200 font-semibold">{firstGroup.patientId}</span>
          </div>
          <div>
            <span className="text-slate-500 block font-medium">STUDY DESCRIPTION</span>
            <span className="text-slate-200 font-semibold">{firstGroup.studyDescription}</span>
          </div>
        </div>

        {/* Series Selection Table */}
        <div className="overflow-hidden border border-slate-800 rounded-xl bg-slate-950/20">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-900/50 text-slate-400 text-xs font-semibold border-b border-slate-850">
                <th className="p-4 w-12 text-center">
                  <input
                    type="checkbox"
                    checked={selectedSeriesUIDs.length === seriesGroups.length}
                    onChange={handleSelectAll}
                    className="accent-violet-600 rounded cursor-pointer w-4 h-4"
                  />
                </th>
                <th className="p-4 w-24">Modality</th>
                <th className="p-4 w-20 text-center">Series #</th>
                <th className="p-4">Series Description</th>
                <th className="p-4 w-28 text-right">Slice Count</th>
              </tr>
            </thead>
            <tbody className="text-sm divide-y divide-slate-850">
              {seriesGroups.map((group) => {
                const isSelected = selectedSeriesUIDs.includes(group.seriesInstanceUID);
                return (
                  <tr
                    key={group.seriesInstanceUID}
                    onClick={() => handleCheckboxChange(group.seriesInstanceUID)}
                    className={`hover:bg-slate-800/30 transition-colors cursor-pointer ${
                      isSelected ? 'bg-violet-950/5' : ''
                    }`}
                  >
                    <td className="p-4 text-center" onClick={(e) => e.stopPropagation()}>
                      <input
                        type="checkbox"
                        checked={isSelected}
                        onChange={() => handleCheckboxChange(group.seriesInstanceUID)}
                        className="accent-violet-600 rounded cursor-pointer w-4 h-4"
                      />
                    </td>
                    <td className="p-4">
                      <span className={`px-2 py-0.5 rounded text-[10px] font-bold border ${getModalityBadgeStyle(group.modality)}`}>
                        {group.modality}
                      </span>
                    </td>
                    <td className="p-4 text-center text-slate-400 font-mono text-xs">
                      {group.seriesNumber}
                    </td>
                    <td className="p-4 font-medium text-slate-200">
                      {group.seriesDescription}
                    </td>
                    <td className="p-4 text-right text-slate-400 font-mono">
                      {group.slices.length} slices
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {/* Buttons */}
        <div className="flex items-center justify-between pt-4 border-t border-slate-850">
          <button
            onClick={() => setSeriesGroups([])}
            className="px-5 py-2.5 bg-slate-850 hover:bg-slate-800 active:bg-slate-900 border border-slate-700 text-slate-300 rounded-lg text-sm font-medium transition-colors"
          >
            ← Upload Different Folder
          </button>
          
          <button
            onClick={handleLoadSelected}
            disabled={selectedSeriesUIDs.length === 0}
            className={`flex items-center gap-2 px-6 py-2.5 text-sm font-medium rounded-lg transition-all shadow-lg ${
              selectedSeriesUIDs.length > 0
                ? 'bg-violet-600 hover:bg-violet-500 active:bg-violet-700 text-white shadow-violet-600/20'
                : 'bg-slate-800 text-slate-500 cursor-not-allowed shadow-none border border-slate-700/50'
            }`}
          >
            Load Selected ({selectedSlicesCount} slices)
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col items-center justify-center p-8 max-w-2xl w-full mx-auto">
      <input
        type="file"
        ref={fileInputRef}
        onChange={handleFileChange}
        className="hidden"
        multiple
        accept=".dcm"
      />
      <input
        {...({
          type: 'file',
          ref: folderInputRef,
          onChange: handleFileChange,
          className: 'hidden',
          webkitdirectory: '',
          directory: '',
          multiple: true,
        } as any)}
      />

      <div
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        className={`w-full border-2 border-dashed rounded-2xl p-12 flex flex-col items-center justify-center transition-all duration-300 cursor-pointer ${
          isDragOver
            ? 'border-violet-500 bg-violet-950/20 shadow-lg shadow-violet-500/10'
            : 'border-slate-800 bg-slate-900/40 hover:border-slate-700 hover:bg-slate-900/60'
        }`}
        onClick={() => fileInputRef.current?.click()}
      >
        {loading ? (
          <div className="flex flex-col items-center w-full space-y-4">
            <div className="relative w-20 h-20 flex items-center justify-center">
              <div className="absolute inset-0 border-4 border-slate-800 rounded-full"></div>
              <div className="absolute inset-0 border-4 border-violet-500 border-t-transparent rounded-full animate-spin"></div>
              <Upload className="w-8 h-8 text-violet-400" />
            </div>
            <div className="text-center">
              <h3 className="text-lg font-medium text-slate-200">Processing DICOM files...</h3>
              <p className="text-sm text-slate-400 mt-1">Reading headers and sorting volumes</p>
            </div>
            <div className="w-64 bg-slate-800 rounded-full h-2 overflow-hidden mt-2">
              <div
                className="bg-violet-500 h-full transition-all duration-150"
                style={{ width: `${progress}%` }}
              ></div>
            </div>
            <span className="text-xs font-semibold text-violet-400 mt-1">{progress}%</span>
          </div>
        ) : (
          <div className="flex flex-col items-center text-center space-y-4">
            <div className="p-4 bg-slate-800/80 rounded-2xl text-violet-400 shadow-inner">
              <Upload className="w-10 h-10" />
            </div>
            <div>
              <h3 className="text-xl font-semibold text-slate-200">Drag & Drop DICOM Files</h3>
              <p className="text-sm text-slate-400 mt-2 max-w-md">
                Drop multiple local `.dcm` files here, or click to upload. 
                For best results, upload a full study folder.
              </p>
            </div>
            <div className="flex gap-4 pt-4">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  fileInputRef.current?.click();
                }}
                className="flex items-center gap-2 px-5 py-2.5 bg-violet-600 hover:bg-violet-500 active:bg-violet-700 text-white rounded-lg text-sm font-medium transition-colors shadow-lg shadow-violet-600/20"
              >
                <Upload className="w-4 h-4" />
                Select Files
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  folderInputRef.current?.click();
                }}
                className="flex items-center gap-2 px-5 py-2.5 bg-slate-800 hover:bg-slate-700 active:bg-slate-900 text-slate-200 rounded-lg text-sm font-medium transition-colors border border-slate-700"
              >
                <FolderOpen className="w-4 h-4 text-violet-400" />
                Select Folder
              </button>
            </div>
          </div>
        )}
      </div>

      {error && (
        <div className="mt-6 flex items-start gap-3 p-4 bg-rose-950/20 border border-rose-800/50 rounded-xl text-rose-300 text-sm w-full">
          <AlertCircle className="w-5 h-5 text-rose-400 flex-shrink-0 mt-0.5" />
          <div>
            <span className="font-semibold">Error:</span> {error}
          </div>
        </div>
      )}
    </div>
  );
};
