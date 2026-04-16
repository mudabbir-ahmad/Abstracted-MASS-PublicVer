import { Alert } from 'react-native';

export const logError = (tag, error) => {
  const message = error instanceof Error ? error.message : String(error);
  console.error(`[${tag}] ${message}`);
};

export const alertError = (title, error, buttons) => {
  const message = error instanceof Error ? error.message : String(error);
  console.error(`[${title}] ${message}`);
  Alert.alert(title, message, buttons || [{ text: 'OK' }]);
};

export default { logError, alertError };

