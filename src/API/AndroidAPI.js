const GooglePhotosAPI = (getAccessToken) => {
  const PICKER_ROOT = 'https://photospicker.googleapis.com/v1';

  const callFetch = async (endpoint, method = 'GET', dataObj = null) => {
    const token = await getAccessToken();
    if (!token) return { isSuccess: false, message: 'Missing access token' };

    const requestObj = {
      method,
      headers: { Authorization: `Bearer ${token}` },
    };

    if (dataObj) {
      requestObj.headers['Content-Type'] = 'application/json';
      requestObj.body = JSON.stringify(dataObj);
    }

    try {
      const response = await fetch(endpoint, requestObj);
      const result = response.status !== 204 ? await response.json() : null;
      return response.ok
        ? { isSuccess: true, result }
        : { isSuccess: false, message: result?.error?.message || 'Request failed' };
    } catch (error) {
      return { isSuccess: false, message: error.message };
    }
  };

  return {
    createSession: () => callFetch(`${PICKER_ROOT}/sessions`, 'POST', {}),

    getSession: (sessionId) => callFetch(`${PICKER_ROOT}/sessions/${sessionId}`, 'GET'),

    listMediaItems: (sessionId, pageSize = 25, pageToken) => {
      const params = new URLSearchParams({ sessionId, pageSize: String(pageSize) });
      if (pageToken) params.append('pageToken', pageToken);
      return callFetch(`${PICKER_ROOT}/mediaItems?${params.toString()}`, 'GET');
    },
  };
};

export default GooglePhotosAPI;
