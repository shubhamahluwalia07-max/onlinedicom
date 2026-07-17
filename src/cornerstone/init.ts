import { 
  init as csRenderInit, 
  volumeLoader, 
  cornerstoneStreamingImageVolumeLoader 
} from '@cornerstonejs/core';
import { init as csToolsInit } from '@cornerstonejs/tools';
import cornerstoneDICOMImageLoader from '@cornerstonejs/dicom-image-loader';

let initialized = false;

export async function initCornerstone() {
  if (initialized) return;

  try {
    // 1. Initialize Cornerstone Core
    await csRenderInit();

    // 2. Initialize Cornerstone Tools
    await csToolsInit();

    // 3. Initialize DICOM Image Loader with options directly
    // Setting useLegacyMetadataProvider: true is CRITICAL because the DICOM upload component
    // populates metadata via wadouri.dataSetCacheManager, which is only queried by the legacy provider.
    cornerstoneDICOMImageLoader.init({
      maxWebWorkers: Math.min(navigator.hardwareConcurrency || 1, 4),
      decodeConfig: {
        usePDFJS: false,
      },
      useLegacyMetadataProvider: true,
    });

    // 4. Register volume loaders explicitly for both custom and standard schemes
    volumeLoader.registerVolumeLoader(
      'cornerstoneJS',
      cornerstoneStreamingImageVolumeLoader as any
    );
    volumeLoader.registerVolumeLoader(
      'cornerstoneStreamingImageVolume',
      cornerstoneStreamingImageVolumeLoader as any
    );

    initialized = true;
    console.log('Cornerstone3D initialized successfully.');
  } catch (error) {
    console.error('Failed to initialize Cornerstone3D:', error);
    throw error;
  }
}
