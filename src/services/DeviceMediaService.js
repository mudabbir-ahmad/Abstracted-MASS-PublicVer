import * as MediaLibrary from 'expo-media-library';
import MediaMetadataService from './MediaMetadataService';

const EMPTY_MEDIA_PAGE = { mediaItems: [], endCursor: null, hasNextPage: false };

const DeviceMediaService = {
  requestPermission: async () => {
    const { status } = await MediaLibrary.requestPermissionsAsync();
    if (status !== 'granted') {
      console.warn('Media library permission denied');
      return false;
    }
    return true;
  },

  getPhotos: async (pageSize = 100, after = null, mediaType = 'all') => {
    const hasPermission = await DeviceMediaService.requestPermission();
    if (!hasPermission) {
      return EMPTY_MEDIA_PAGE;
    }

    const mediaTypeFilter =
      mediaType === 'photo' ? MediaLibrary.MediaType.photo
        : mediaType === 'video' ? MediaLibrary.MediaType.video
          : [MediaLibrary.MediaType.photo, MediaLibrary.MediaType.video];

    const options = {
      first: pageSize,
      mediaType: mediaTypeFilter,
      sortBy: [[MediaLibrary.SortBy.creationTime, false]],
    };
    if (after) options.after = after;

    const result = await MediaLibrary.getAssetsAsync(options);

    const mediaItems = await Promise.all(
      result.assets.map((a) => MediaMetadataService.deviceAssetToMediaItem(a))
    );

    return {
      mediaItems,
      endCursor: result.endCursor || null,
      hasNextPage: result.hasNextPage || false,
    };
  },

  getAlbums: async () => {
    const hasPermission = await DeviceMediaService.requestPermission();
    if (!hasPermission) return [];

    const albums = await MediaLibrary.getAlbumsAsync({
      includeSmartAlbums: true,
    });

    return albums.map((album) => ({
      id: album.id,
      title: album.title,
      count: album.assetCount,
    }));
  },

  getAlbumPhotos: async (albumId, pageSize = 100, after = null) => {
    const hasPermission = await DeviceMediaService.requestPermission();
    if (!hasPermission) {
      return EMPTY_MEDIA_PAGE;
    }

    const album = await MediaLibrary.getAlbumAsync(albumId);
    if (!album) return EMPTY_MEDIA_PAGE;

    const options = {
      first: pageSize,
      album,
      sortBy: [[MediaLibrary.SortBy.creationTime, false]],
    };
    if (after) options.after = after;

    const result = await MediaLibrary.getAssetsAsync(options);

    const mediaItems = await Promise.all(
      result.assets.map((a) => MediaMetadataService.deviceAssetToMediaItem(a))
    );

    return {
      mediaItems,
      endCursor: result.endCursor || null,
      hasNextPage: result.hasNextPage || false,
    };
  },
};

export default DeviceMediaService;

