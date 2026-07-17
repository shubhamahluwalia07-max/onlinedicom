import { useState, useEffect } from 'react';
import { initCornerstone } from './cornerstone/init';
import { DICOMUpload } from './components/DICOMUpload';
import { DICOMViewer } from './components/DICOMViewer';
import { Shield, BrainCircuit, Activity, Cpu } from 'lucide-react';

interface UploadedData {
  imageIds: string[];
  metadata: {
    patientName?: string;
    patientId?: string;
    studyDescription?: string;
    seriesDescription?: string;
    numSlices: number;
  };
}

function App() {
  const [isInitializing, setIsInitializing] = useState(true);
  const [initError, setInitError] = useState<string | null>(null);
  const [viewerData, setViewerData] = useState<UploadedData | null>(null);

  useEffect(() => {
    // Initialize Cornerstone3D core & tools on app load
    initCornerstone()
      .then(() => {
        setIsInitializing(false);
      })
      .catch((err) => {
        console.error(err);
        setInitError(
          'Failed to initialize medical rendering engine. Please ensure your browser supports WebGL and hardware acceleration is enabled.'
        );
        setIsInitializing(false);
      });
  }, []);

  const handleUploadComplete = (imageIds: string[], metadata: any) => {
    setViewerData({ imageIds, metadata });
  };

  const handleBackToUpload = () => {
    setViewerData(null);
  };

  if (isInitializing) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center bg-slate-950 text-slate-100 p-6">
        <div className="relative w-24 h-24 flex items-center justify-center mb-6">
          <div className="absolute inset-0 border-4 border-slate-900 rounded-full"></div>
          <div className="absolute inset-0 border-4 border-t-violet-500 border-r-violet-400 rounded-full animate-spin"></div>
          <Activity className="w-10 h-10 text-violet-400 animate-pulse" />
        </div>
        <h2 className="text-xl font-bold tracking-tight text-slate-200">Initializing Core Engine</h2>
        <p className="text-sm text-slate-400 mt-2">Loading WebGL viewport layers and decoders...</p>
      </div>
    );
  }

  if (initError) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center bg-slate-950 text-slate-100 p-6">
        <div className="p-4 bg-rose-950/20 border border-rose-800/50 rounded-2xl max-w-md text-center space-y-4">
          <h2 className="text-xl font-bold text-rose-400">Initialization Error</h2>
          <p className="text-sm text-rose-300">{initError}</p>
          <button
            onClick={() => window.location.reload()}
            className="w-full py-2.5 bg-rose-600 hover:bg-rose-500 active:bg-rose-700 text-white rounded-lg text-sm font-medium transition-colors"
          >
            Retry Loading
          </button>
        </div>
      </div>
    );
  }

  if (viewerData) {
    return (
      <DICOMViewer
        imageIds={viewerData.imageIds}
        metadata={viewerData.metadata}
        onBackToUpload={handleBackToUpload}
      />
    );
  }

  return (
    <div className="flex-1 flex flex-col bg-[#0b0f19] text-slate-100 overflow-y-auto">
      {/* Decorative background glow elements */}
      <div className="absolute top-0 left-1/4 w-[500px] h-[500px] bg-violet-600/5 rounded-full blur-[120px] pointer-events-none" />
      <div className="absolute bottom-10 right-1/4 w-[400px] h-[400px] bg-blue-600/5 rounded-full blur-[100px] pointer-events-none" />

      {/* Navigation Header */}
      <header className="h-16 px-8 border-b border-slate-900/60 bg-slate-950/40 backdrop-blur-md flex items-center justify-between z-10">
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 rounded-lg bg-gradient-to-tr from-violet-600 to-indigo-500 flex items-center justify-center shadow-lg shadow-violet-600/30">
            <Activity className="w-4 h-4 text-white" />
          </div>
          <div>
            <span className="font-extrabold text-base tracking-tight bg-gradient-to-r from-slate-100 to-slate-300 bg-clip-text text-transparent">
              Dicom<span className="text-violet-400 font-bold">Online</span>
            </span>
          </div>
        </div>
        <div className="flex items-center gap-2 text-xs text-slate-400 bg-slate-900/50 px-3 py-1.5 rounded-full border border-slate-800">
          <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-ping" />
          <span>Local GPU Acceleration Active</span>
        </div>
      </header>

      {/* Main Container */}
      <main className="flex-1 max-w-6xl w-full mx-auto px-6 py-12 flex flex-col items-center justify-center z-10 space-y-12">
        <div className="text-center space-y-4 max-w-xl">
          <h1 className="text-4xl md:text-5xl font-extrabold tracking-tight leading-none bg-gradient-to-b from-white via-slate-100 to-slate-400 bg-clip-text text-transparent">
            Zero-Installation DICOM Viewer
          </h1>
          <p className="text-slate-400 text-sm md:text-base leading-relaxed">
            Drag and drop your local DICOM series or study directory to construct a 3D medical volume and perform multiplanar reconstruction directly in your web browser.
          </p>
        </div>

        {/* Upload Box */}
        <DICOMUpload onUploadComplete={handleUploadComplete} />

        {/* Feature Cards Grid */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 w-full pt-6">
          <div className="p-6 bg-slate-900/40 border border-slate-800 rounded-2xl flex flex-col space-y-3">
            <div className="p-3 bg-violet-600/10 text-violet-400 w-fit rounded-xl border border-violet-500/20">
              <Shield className="w-5 h-5" />
            </div>
            <h3 className="font-semibold text-slate-200">100% Client-Side Privacy</h3>
            <p className="text-xs text-slate-400 leading-relaxed">
              Your sensitive medical scans never leave your local computer. Files are read directly in the sandbox of your browser using the HTML5 File API. No backend, no data transmission.
            </p>
          </div>

          <div className="p-6 bg-slate-900/40 border border-slate-800 rounded-2xl flex flex-col space-y-3">
            <div className="p-3 bg-violet-600/10 text-violet-400 w-fit rounded-xl border border-violet-500/20">
              <BrainCircuit className="w-5 h-5" />
            </div>
            <h3 className="font-semibold text-slate-200">Volumetric MPR</h3>
            <p className="text-xs text-slate-400 leading-relaxed">
              Loads an entire image stack to reconstruct Coronal and Sagittal planes on the fly from standard Axial slices, providing detailed multi-planar imaging insights.
            </p>
          </div>

          <div className="p-6 bg-slate-900/40 border border-slate-800 rounded-2xl flex flex-col space-y-3">
            <div className="p-3 bg-violet-600/10 text-violet-400 w-fit rounded-xl border border-violet-500/20">
              <Cpu className="w-5 h-5" />
            </div>
            <h3 className="font-semibold text-slate-200">Interactive Precision Tools</h3>
            <p className="text-xs text-slate-400 leading-relaxed">
              Equipped with standard clinical tools: adjust contrast with Window/Level, measure real-world anatomical distances with the Length tool, and measure angles on target regions.
            </p>
          </div>
        </div>
      </main>

      {/* Footer */}
      <footer className="py-6 text-center text-xs text-slate-600 border-t border-slate-900/60 bg-slate-950/20">
        <span>© 2026 DicomOnline DICOM Viewer. All operations execute locally in your sandbox.</span>
      </footer>
    </div>
  );
}

export default App;
