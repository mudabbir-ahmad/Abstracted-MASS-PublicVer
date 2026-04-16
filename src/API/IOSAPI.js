const iCloudPhotosAPI = () => ({
  listMediaItems: async () => ({ isSuccess: false, message: 'iCloud API not available' }),
  getMediaItem: async () => ({ isSuccess: false, message: 'iCloud API not available' }),
  getAlbums: async () => ({ isSuccess: false, message: 'iCloud API not available' }),
});

export default iCloudPhotosAPI;
