import { requireNativeModule } from 'expo-modules-core';

const ExpoCrypto = requireNativeModule('ExpoCrypto');
const SHA_256 = 'SHA-256';
const HEX_ENCODING = 'hex';

class CredentialEncryption {
  async hashPassword(password) {
    try {
      if (!password) throw new Error('Password is required');
      return await ExpoCrypto.digestStringAsync(SHA_256, password, { encoding: HEX_ENCODING });
    } catch (error) {
      console.error('Password hashing error:', error);
      throw new Error('Failed to hash password: ' + error.message);
    }
  }

  async verifyPassword(password, storedHash) {
    try {
      const hash = await this.hashPassword(password);
      return hash === storedHash;
    } catch (error) {
      console.error('Password verification error:', error);
      throw new Error('Failed to verify password: ' + error.message);
    }
  }

  encrypt(data) {
    try {
      if (!data) throw new Error('No data provided to encrypt');
      const jsonString = JSON.stringify(data);
      return btoa(unescape(encodeURIComponent(jsonString)));
    } catch (error) {
      console.error('Encryption error:', error);
      throw new Error('Failed to encrypt data: ' + error.message);
    }
  }

  decrypt(encryptedData) {
    try {
      if (!encryptedData) return null;
      const jsonString = decodeURIComponent(escape(atob(encryptedData)));
      return JSON.parse(jsonString);
    } catch (error) {
      console.error('Decryption error:', error);
      throw new Error('Failed to decrypt data: ' + error.message);
    }
  }
}

export default new CredentialEncryption();
