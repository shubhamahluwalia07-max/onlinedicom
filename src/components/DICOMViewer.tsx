import React, { useEffect, useRef, useState } from 'react';
import { 
  RenderingEngine, 
  Enums as csEnums, 
  volumeLoader,
  setVolumesForViewports
} from '@cornerstonejs/core';
import * as csTools from '@cornerstonejs/tools';
import { 
  Sliders, 
  Ruler, 
  Compass, 
  RefreshCw, 
  Info,
  Layers,
  Box
} from 'lucide-react';

interface DICOMViewerProps {
  imageIds: string[];
  metadata: {
    patientName?: string;
    patientId?: string;
    studyDescription?: string;
    seriesDescription?: string;
    numSlices: number;
  };
  onBackToUpload: () => void;
}

export const DICOMViewer: React.FC<DICOMViewerProps> = ({ imageIds, metadata, onBackToUpload }) => {
  const axialRef = useRef<HTMLDivElement>(null);
  const coronalRef = useRef<HTMLDivElement>(null);
  const sagittalRef = useRef<HTMLDivElement>(null);
  const volume3dRef = useRef<HTMLDivElement>(null);
  
  const renderingEngineRef = useRef<RenderingEngine | null>(null);
  const [activeTool, setActiveToolState] = useState<string>('WindowLevel');
  const [layoutMode, setLayoutMode] = useState<'MPR' | 'MPR_3D'>('MPR');
  const [preset3d, setPreset3d] = useState<string>('CT-Bone');
  
  const [loadingProgress, setLoadingProgress] = useState<number>(0);
  const [isVolumeLoaded, setIsVolumeLoaded] = useState<boolean>(false);
  const [currentSliceIndex, setCurrentSliceIndex] = useState<{ [key: string]: number }>({
    AXIAL: 0,
    CORONAL: 0,
    SAGITTAL: 0
  });

  const renderingEngineId = 'mpr-rendering-engine';
  const volumeId = 'cornerstoneJS:mprVolume';
  const toolGroupId = 'mpr-tool-group';

  // Update 3D viewport preset dynamically if active
  useEffect(() => {
    if (layoutMode === 'MPR_3D' && renderingEngineRef.current && isVolumeLoaded) {
      try {
        const viewport3D = renderingEngineRef.current.getViewport('3D') as any;
        if (viewport3D) {
          viewport3D.setProperties({ preset: preset3d });
          renderingEngineRef.current.render();
        }
      } catch (err) {
        console.error('Error updating 3D preset:', err);
      }
    }
  }, [preset3d, layoutMode, isVolumeLoaded]);

  // Initialize viewports and load volume
  useEffect(() => {
    if (imageIds.length === 0 || !axialRef.current || !coronalRef.current || !sagittalRef.current) return;

    let destroyed = false;

    const setupViewer = async () => {
      try {
        setIsVolumeLoaded(false);
        setLoadingProgress(0);

        // 1. Create rendering engine
        const renderingEngine = new RenderingEngine(renderingEngineId);
        renderingEngineRef.current = renderingEngine;

        // 2. Define and register viewports based on layout mode
        const viewportInputArray: any[] = [
          {
            viewportId: 'AXIAL',
            type: csEnums.ViewportType.ORTHOGRAPHIC,
            element: axialRef.current!,
            defaultOptions: {
              orientation: csEnums.OrientationAxis.AXIAL,
              background: [0, 0, 0] as [number, number, number],
            },
          },
          {
            viewportId: 'CORONAL',
            type: csEnums.ViewportType.ORTHOGRAPHIC,
            element: coronalRef.current!,
            defaultOptions: {
              orientation: csEnums.OrientationAxis.CORONAL,
              background: [0, 0, 0] as [number, number, number],
            },
          },
          {
            viewportId: 'SAGITTAL',
            type: csEnums.ViewportType.ORTHOGRAPHIC,
            element: sagittalRef.current!,
            defaultOptions: {
              orientation: csEnums.OrientationAxis.SAGITTAL,
              background: [0, 0, 0] as [number, number, number],
            },
          },
        ];

        // Add 3D Volume viewport if layout includes it
        if (layoutMode === 'MPR_3D' && volume3dRef.current) {
          viewportInputArray.push({
            viewportId: '3D',
            type: csEnums.ViewportType.VOLUME_3D,
            element: volume3dRef.current!,
            defaultOptions: {
              orientation: csEnums.OrientationAxis.AXIAL,
              background: [0.05, 0.05, 0.05] as [number, number, number],
            },
          });
        }

        renderingEngine.setViewports(viewportInputArray);

        // 3. Initialize Tools
        csTools.addTool(csTools.WindowLevelTool);
        csTools.addTool(csTools.ZoomTool);
        csTools.addTool(csTools.PanTool);
        csTools.addTool(csTools.LengthTool);
        csTools.addTool(csTools.AngleTool);
        csTools.addTool(csTools.StackScrollTool);
        csTools.addTool(csTools.TrackballRotateTool);

        // Create tool group
        let toolGroup = csTools.ToolGroupManager.getToolGroup(toolGroupId);
        if (!toolGroup) {
          toolGroup = csTools.ToolGroupManager.createToolGroup(toolGroupId)!;
        }

        // Add tools to tool group
        toolGroup.addTool(csTools.WindowLevelTool.toolName);
        toolGroup.addTool(csTools.ZoomTool.toolName);
        toolGroup.addTool(csTools.PanTool.toolName);
        toolGroup.addTool(csTools.LengthTool.toolName);
        toolGroup.addTool(csTools.AngleTool.toolName);
        toolGroup.addTool(csTools.StackScrollTool.toolName);
        toolGroup.addTool(csTools.TrackballRotateTool.toolName);

        // Set default tool bindings
        toolGroup.setToolActive(csTools.WindowLevelTool.toolName, {
          bindings: [{ mouseButton: csTools.Enums.MouseBindings.Primary }],
        });
        toolGroup.setToolActive(csTools.ZoomTool.toolName, {
          bindings: [{ mouseButton: csTools.Enums.MouseBindings.Secondary }],
        });
        toolGroup.setToolActive(csTools.PanTool.toolName, {
          bindings: [{ mouseButton: csTools.Enums.MouseBindings.Auxiliary }],
        });
        
        // Active stack scrolling on mouse wheel
        toolGroup.setToolActive(csTools.StackScrollTool.toolName, {
          bindings: [{ mouseButton: csTools.Enums.MouseBindings.Wheel }],
        });

        // Set TrackballRotate active on left click (only acts on 3D viewport)
        toolGroup.setToolActive(csTools.TrackballRotateTool.toolName, {
          bindings: [{ mouseButton: csTools.Enums.MouseBindings.Primary }],
        });

        // Passive tools
        toolGroup.setToolPassive(csTools.LengthTool.toolName);
        toolGroup.setToolPassive(csTools.AngleTool.toolName);

        // Link viewports to tool group
        toolGroup.addViewport('AXIAL', renderingEngineId);
        toolGroup.addViewport('CORONAL', renderingEngineId);
        toolGroup.addViewport('SAGITTAL', renderingEngineId);
        if (layoutMode === 'MPR_3D') {
          toolGroup.addViewport('3D', renderingEngineId);
        }

        // 4. Create and cache volume
        const volume = await volumeLoader.createAndCacheVolume(volumeId, { imageIds });

        if (destroyed) return;

        // Set up volume loading callback for progress indicator
        volume.load((progressEvent: any) => {
          if (progressEvent && progressEvent.loaded && progressEvent.total) {
            const percent = Math.round((progressEvent.loaded / progressEvent.total) * 100);
            setLoadingProgress(percent);
          }
        });

        // Load volume data into memory
        await volume.load();

        if (destroyed) return;

        // Set volume on viewports
        const activeViewportIds = ['AXIAL', 'CORONAL', 'SAGITTAL'];
        if (layoutMode === 'MPR_3D') {
          activeViewportIds.push('3D');
        }

        await setVolumesForViewports(
          renderingEngine,
          [{ volumeId }],
          activeViewportIds
        );

        // Apply 3D rendering properties
        if (layoutMode === 'MPR_3D') {
          const viewport3D = renderingEngine.getViewport('3D') as any;
          if (viewport3D) {
            viewport3D.setProperties({ preset: preset3d });
            viewport3D.resetCamera();
          }
        }

        // Render the viewports
        renderingEngine.render();
        setIsVolumeLoaded(true);

        // Set up custom viewport event listener to track slice changes
        const handleCameraModified = (evt: any) => {
          const { viewportId } = evt.detail;
          if (viewportId === '3D') return; // Ignore camera rotations of 3D

          const vp = renderingEngine.getViewport(viewportId) as any;
          if (vp && vp.getCurrentImageIdIndex) {
            const index = vp.getCurrentImageIdIndex();
            setCurrentSliceIndex(prev => ({
              ...prev,
              [viewportId]: index >= 0 ? index : 0
            }));
          }
        };

        const viewports = ['AXIAL', 'CORONAL', 'SAGITTAL'];
        viewports.forEach(vpId => {
          const element = renderingEngine.getViewport(vpId)?.element;
          if (element) {
            element.addEventListener(csEnums.Events.CAMERA_MODIFIED, handleCameraModified);
          }
        });

      } catch (err) {
        console.error('Error during viewport creation/loading:', err);
      }
    };

    setupViewer();

    // Handle resizing
    const handleResize = () => {
      if (renderingEngineRef.current) {
        renderingEngineRef.current.resize();
      }
    };
    window.addEventListener('resize', handleResize);

    return () => {
      destroyed = true;
      window.removeEventListener('resize', handleResize);

      // Clean up rendering engine
      if (renderingEngineRef.current) {
        renderingEngineRef.current.destroy();
        renderingEngineRef.current = null;
      }

      // Destroy tool group
      try {
        csTools.ToolGroupManager.destroyToolGroup(toolGroupId);
      } catch (e) {
        // Group might already be destroyed
      }
    };
  }, [imageIds, layoutMode]);

  // Set the active tool for left click on 2D viewports
  const handleToolSelection = (toolName: string) => {
    setActiveToolState(toolName);
    const toolGroup = csTools.ToolGroupManager.getToolGroup(toolGroupId);
    if (!toolGroup) return;

    // Reset standard tools to passive
    toolGroup.setToolPassive(csTools.WindowLevelTool.toolName);
    toolGroup.setToolPassive(csTools.LengthTool.toolName);
    toolGroup.setToolPassive(csTools.AngleTool.toolName);

    // Make target tool active on left-click
    if (toolName === 'WindowLevel') {
      toolGroup.setToolActive(csTools.WindowLevelTool.toolName, {
        bindings: [{ mouseButton: csTools.Enums.MouseBindings.Primary }],
      });
    } else if (toolName === 'Length') {
      toolGroup.setToolActive(csTools.LengthTool.toolName, {
        bindings: [{ mouseButton: csTools.Enums.MouseBindings.Primary }],
      });
    } else if (toolName === 'Angle') {
      toolGroup.setToolActive(csTools.AngleTool.toolName, {
        bindings: [{ mouseButton: csTools.Enums.MouseBindings.Primary }],
      });
    }

    // Keep right and middle click bindings active
    toolGroup.setToolActive(csTools.ZoomTool.toolName, {
      bindings: [{ mouseButton: csTools.Enums.MouseBindings.Secondary }],
    });
    toolGroup.setToolActive(csTools.PanTool.toolName, {
      bindings: [{ mouseButton: csTools.Enums.MouseBindings.Auxiliary }],
    });

    // Keep TrackballRotate active on left click for 3D
    toolGroup.setToolActive(csTools.TrackballRotateTool.toolName, {
      bindings: [{ mouseButton: csTools.Enums.MouseBindings.Primary }],
    });
  };

  const resetViews = () => {
    if (!renderingEngineRef.current) return;
    
    const viewports = ['AXIAL', 'CORONAL', 'SAGITTAL'];
    if (layoutMode === 'MPR_3D') {
      viewports.push('3D');
    }
    viewports.forEach((id) => {
      const viewport = renderingEngineRef.current?.getViewport(id);
      if (viewport) {
        viewport.resetCamera();
      }
    });
    renderingEngineRef.current.render();
  };

  const toggle3DLayout = () => {
    setLayoutMode(prev => prev === 'MPR' ? 'MPR_3D' : 'MPR');
  };

  return (
    <div className="flex-1 flex flex-col h-full bg-slate-950 text-slate-100 overflow-hidden">
      {/* Viewport Header Toolbar */}
      <header className="h-16 border-b border-slate-900 bg-slate-900/60 backdrop-blur-md px-6 flex items-center justify-between z-10">
        <div className="flex items-center gap-4">
          <button
            onClick={onBackToUpload}
            className="text-xs font-semibold px-3 py-1.5 bg-slate-800 hover:bg-slate-700 active:bg-slate-900 border border-slate-700 text-slate-300 rounded transition-colors"
          >
            ← Upload New
          </button>
          <div className="h-4 w-px bg-slate-800" />
          <div className="flex items-center gap-2">
            <Layers className="w-5 h-5 text-violet-400" />
            <span className="font-semibold text-sm">MPR Volumetric Viewer</span>
          </div>
        </div>

        {/* Tools Selector Toolbar */}
        <div className="flex items-center gap-2 bg-slate-950/60 p-1 rounded-xl border border-slate-800">
          <button
            onClick={() => handleToolSelection('WindowLevel')}
            title="Window/Level (Left Click + Drag)"
            className={`flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-medium transition-all ${
              activeTool === 'WindowLevel'
                ? 'bg-violet-600 text-white shadow-lg shadow-violet-600/20'
                : 'text-slate-400 hover:text-slate-200 hover:bg-slate-900'
            }`}
          >
            <Sliders className="w-4 h-4" />
            Window/Level
          </button>
          
          <button
            onClick={() => handleToolSelection('Length')}
            title="Length Measurement (Left Click + Drag)"
            className={`flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-medium transition-all ${
              activeTool === 'Length'
                ? 'bg-violet-600 text-white shadow-lg shadow-violet-600/20'
                : 'text-slate-400 hover:text-slate-200 hover:bg-slate-900'
            }`}
          >
            <Ruler className="w-4 h-4" />
            Length
          </button>

          <button
            onClick={() => handleToolSelection('Angle')}
            title="Angle Measurement (Left Click + Drag)"
            className={`flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-medium transition-all ${
              activeTool === 'Angle'
                ? 'bg-violet-600 text-white shadow-lg shadow-violet-600/20'
                : 'text-slate-400 hover:text-slate-200 hover:bg-slate-900'
            }`}
          >
            <Compass className="w-4 h-4" />
            Angle
          </button>

          <div className="w-px h-6 bg-slate-800 mx-1" />

          {/* 3D Volume Layout Toggle */}
          <button
            onClick={toggle3DLayout}
            title={layoutMode === 'MPR' ? "Enable Volume Rendering (3D)" : "Disable Volume Rendering (3D)"}
            className={`flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium transition-all ${
              layoutMode === 'MPR_3D'
                ? 'bg-indigo-600 text-white shadow-lg shadow-indigo-600/20'
                : 'text-slate-400 hover:text-slate-200 hover:bg-slate-900'
            }`}
          >
            <Box className="w-4 h-4" />
            <span>3D Volume</span>
          </button>

          {/* 3D Preset Selection Dropdown */}
          {layoutMode === 'MPR_3D' && (
            <select
              value={preset3d}
              onChange={(e) => setPreset3d(e.target.value)}
              title="3D Volume Rendering Preset"
              className="bg-slate-900 border border-slate-800 text-[11px] text-slate-350 px-2 py-1 rounded-md outline-none cursor-pointer focus:border-indigo-500 transition-colors mr-1 font-medium"
            >
              <option value="CT-Bone">Bone rendering</option>
              <option value="CT-Chest-Contrast-Enhanced">Soft Tissue</option>
              <option value="CT-Lung">Lung view</option>
              <option value="CT-MIP">MIP Projection</option>
            </select>
          )}

          <div className="w-px h-6 bg-slate-800 mx-1" />

          <button
            onClick={resetViews}
            title="Reset Cameras"
            className="p-2 text-slate-400 hover:text-slate-200 hover:bg-slate-900 rounded-lg transition-all"
          >
            <RefreshCw className="w-4 h-4" />
          </button>
        </div>

        {/* Metadata Banner */}
        <div className="flex items-center gap-4 text-xs text-slate-400 bg-slate-950/40 px-3 py-1.5 rounded-lg border border-slate-900">
          <div className="flex items-center gap-1.5">
            <Info className="w-3.5 h-3.5 text-violet-400" />
            <span className="font-semibold text-slate-300 max-w-[120px] truncate" title={metadata.patientName}>
              {metadata.patientName}
            </span>
          </div>
          <span className="text-slate-600">|</span>
          <span>Slices: {metadata.numSlices}</span>
        </div>
      </header>

      {/* Main Grid Viewports Container */}
      <div className="flex-1 relative bg-slate-950 p-2">
        {/* Loading overlay for the 3D volume */}
        {!isVolumeLoaded && (
          <div className="absolute inset-0 bg-slate-950/95 flex flex-col items-center justify-center z-20 space-y-4">
            <div className="w-16 h-16 relative">
              <div className="absolute inset-0 border-4 border-slate-800 rounded-full"></div>
              <div className="absolute inset-0 border-4 border-violet-500 border-t-transparent rounded-full animate-spin"></div>
            </div>
            <div className="text-center">
              <h3 className="text-lg font-semibold text-slate-200">Reconstructing Volume...</h3>
              <p className="text-sm text-slate-400 mt-1">Preparing multiplanar rendering</p>
            </div>
            {loadingProgress > 0 && (
              <div className="w-64 bg-slate-900 rounded-full h-2 overflow-hidden border border-slate-800">
                <div 
                  className="bg-violet-500 h-full transition-all duration-300"
                  style={{ width: `${loadingProgress}%` }}
                ></div>
              </div>
            )}
            <span className="text-xs text-violet-400 font-semibold">{loadingProgress}% Loaded</span>
          </div>
        )}

        {/* Viewports Grid */}
        <div className={`w-full h-full grid gap-2 ${
          layoutMode === 'MPR_3D' 
            ? 'grid-cols-1 md:grid-cols-2 grid-rows-2' 
            : 'grid-cols-1 md:grid-cols-3'
        }`}>
          {/* Axial Viewport */}
          <div className="relative border border-slate-900 bg-black rounded-xl overflow-hidden group flex flex-col">
            <div className="absolute top-3 left-3 bg-slate-900/80 backdrop-blur-md px-2.5 py-1 rounded text-[10px] font-semibold tracking-wider text-violet-300 uppercase z-10 pointer-events-none">
              Axial
            </div>
            <div className="absolute bottom-3 right-3 bg-slate-900/80 backdrop-blur-md px-2.5 py-1 rounded text-[10px] font-medium text-slate-400 z-10 pointer-events-none">
              Slice: {currentSliceIndex.AXIAL + 1}
            </div>
            <div ref={axialRef} className="cornerstone-viewport flex-1" id="AXIAL" />
          </div>

          {/* Coronal Viewport */}
          <div className="relative border border-slate-900 bg-black rounded-xl overflow-hidden group flex flex-col">
            <div className="absolute top-3 left-3 bg-slate-900/80 backdrop-blur-md px-2.5 py-1 rounded text-[10px] font-semibold tracking-wider text-violet-300 uppercase z-10 pointer-events-none">
              Coronal
            </div>
            <div className="absolute bottom-3 right-3 bg-slate-900/80 backdrop-blur-md px-2.5 py-1 rounded text-[10px] font-medium text-slate-400 z-10 pointer-events-none">
              Slice: {currentSliceIndex.CORONAL + 1}
            </div>
            <div ref={coronalRef} className="cornerstone-viewport flex-1" id="CORONAL" />
          </div>

          {/* Sagittal Viewport */}
          <div className="relative border border-slate-900 bg-black rounded-xl overflow-hidden group flex flex-col">
            <div className="absolute top-3 left-3 bg-slate-900/80 backdrop-blur-md px-2.5 py-1 rounded text-[10px] font-semibold tracking-wider text-violet-300 uppercase z-10 pointer-events-none">
              Sagittal
            </div>
            <div className="absolute bottom-3 right-3 bg-slate-900/80 backdrop-blur-md px-2.5 py-1 rounded text-[10px] font-medium text-slate-400 z-10 pointer-events-none">
              Slice: {currentSliceIndex.SAGITTAL + 1}
            </div>
            <div ref={sagittalRef} className="cornerstone-viewport flex-1" id="SAGITTAL" />
          </div>

          {/* 3D Volume Viewport */}
          {layoutMode === 'MPR_3D' && (
            <div className="relative border border-slate-900 bg-black rounded-xl overflow-hidden group flex flex-col">
              <div className="absolute top-3 left-3 bg-slate-900/80 backdrop-blur-md px-2.5 py-1 rounded text-[10px] font-semibold tracking-wider text-violet-300 uppercase z-10 pointer-events-none">
                3D Volume Rendering
              </div>
              <div className="absolute bottom-3 right-3 bg-slate-900/80 backdrop-blur-md px-2.5 py-1 rounded text-[10px] font-medium text-slate-400 z-10 pointer-events-none">
                Drag to rotate camera
              </div>
              <div ref={volume3dRef} className="cornerstone-viewport flex-1" id="3D" />
            </div>
          )}
        </div>
      </div>

      {/* Instructions footer overlay */}
      <footer className="h-10 border-t border-slate-900 bg-slate-950 px-6 flex items-center justify-between text-[11px] text-slate-500 font-medium select-none">
        <div className="flex gap-4">
          {layoutMode === 'MPR_3D' ? (
            <>
              <span>🖱️ <strong className="text-slate-400">Left Click:</strong> Drag 3D (Rotate) / Drag 2D (Active tool)</span>
              <span>🖱️ <strong className="text-slate-400">Right Click:</strong> Zoom</span>
              <span>🖱️ <strong className="text-slate-400">Middle Click:</strong> Pan</span>
              <span>📜 <strong className="text-slate-400">Scroll Wheel:</strong> Navigate slices</span>
            </>
          ) : (
            <>
              <span>🖱️ <strong className="text-slate-400">Left Click:</strong> Drag active tool</span>
              <span>🖱️ <strong className="text-slate-400">Right Click:</strong> Zoom</span>
              <span>🖱️ <strong className="text-slate-400">Middle Click:</strong> Pan</span>
              <span>📜 <strong className="text-slate-400">Scroll Wheel:</strong> Navigate slices</span>
            </>
          )}
        </div>
        <div>
          <span>Powered by Cornerstone3D & React</span>
        </div>
      </footer>
    </div>
  );
};
