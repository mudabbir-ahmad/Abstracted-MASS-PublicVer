import React, { useState } from 'react';
import {
  StyleSheet, View, Text, TextInput, TouchableOpacity, Alert,
  ActivityIndicator, KeyboardAvoidingView, Platform, Image, ScrollView,
} from 'react-native';
import { useTheme } from '../services/ThemeContext';
import DatabaseService from '../services/DatabaseService';
import { setStoredUserId } from '../services/AuthSession';

const APP_ICON = require('../../assets/icon.png');
const isBlank = (value) => !value?.trim();

const LoginScreen = ({ navigation }) => {
  const { theme } = useTheme();
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);

  const handleLogin = async () => {
    if (isBlank(identifier) || isBlank(password)) {
      Alert.alert('Error', 'Please enter your username/email and password');
      return;
    }

    setLoading(true);
    try {
      const user = await DatabaseService.loginUser(identifier.trim(), password);
      if (user) {
        await setStoredUserId(user.id);
        const accounts = await DatabaseService.getLinkedAccounts(user.id);
        if (accounts.length > 0) {
          navigation.replace('MainTabs', { userId: user.id });
        } else {
          navigation.replace('Onboarding', { userId: user.id });
        }
      } else {
        Alert.alert('Error', 'Invalid username/email or password');
      }
    } catch (error) {
      console.error('Login error:', error);
      Alert.alert('Error', 'Failed to login: ' + error.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      style={[styles.container, { backgroundColor: theme.background }]}
    >
      <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        <View style={styles.content}>
          <View style={styles.headerContainer}>
            <Image source={APP_ICON} style={styles.appIcon} resizeMode="contain" />
            <Text style={[styles.title, { color: theme.text }]}>Photo Library</Text>
            <Text style={[styles.subtitle, { color: theme.textSecondary }]}>Sign in to your account</Text>
          </View>

          <View style={styles.inputContainer}>
            <Text style={[styles.label, { color: theme.textSecondary }]}>Username or Email</Text>
            <TextInput
              style={[styles.input, { backgroundColor: theme.inputBg, borderColor: theme.border, color: theme.text }]}
              placeholder="Enter username or email"
              placeholderTextColor={theme.textTertiary}
              value={identifier}
              onChangeText={setIdentifier}
              editable={!loading}
              autoCapitalize="none"
              autoCorrect={false}
            />

            <Text style={[styles.label, { color: theme.textSecondary }]}>Password</Text>
            <TextInput
              style={[styles.input, { backgroundColor: theme.inputBg, borderColor: theme.border, color: theme.text }]}
              placeholder="Enter your password"
              placeholderTextColor={theme.textTertiary}
              value={password}
              onChangeText={setPassword}
              editable={!loading}
              secureTextEntry
              autoCapitalize="none"
            />

            <TouchableOpacity style={styles.forgotPassword}>
              <Text style={[styles.forgotPasswordText, { color: theme.primary }]}>Forgot Password?</Text>
            </TouchableOpacity>
          </View>

          <TouchableOpacity
            style={[styles.primaryButton, { backgroundColor: theme.primary, borderColor: theme.border }, loading && styles.buttonDisabled]}
            onPress={handleLogin}
            disabled={loading}
          >
            {loading ? (
              <ActivityIndicator color="#fff" />
            ) : (
              <Text style={styles.primaryButtonText}>Login</Text>
            )}
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.secondaryButton, { backgroundColor: theme.background, borderColor: theme.border }]}
            onPress={() => navigation.navigate('Register')}
            disabled={loading}
          >
            <Text style={[styles.secondaryButtonText, { color: theme.text }]}>Register</Text>
          </TouchableOpacity>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1 },
  scrollContent: { flexGrow: 1, justifyContent: 'center' },
  content: { paddingHorizontal: 24, paddingVertical: 40 },
  headerContainer: { marginBottom: 36, alignItems: 'center' },
  appIcon: { width: 80, height: 80, marginBottom: 16, borderRadius: 16 },
  title: { fontSize: 28, fontWeight: '700', marginBottom: 8 },
  subtitle: { fontSize: 15 },
  inputContainer: { marginBottom: 24 },
  label: { fontSize: 13, fontWeight: '600', marginBottom: 6, marginTop: 16 },
  input: {
    borderWidth: 1, borderRadius: 8, paddingHorizontal: 14, paddingVertical: 12, fontSize: 15,
  },
  forgotPassword: { alignSelf: 'flex-end', marginTop: 8 },
  forgotPasswordText: { fontSize: 13, fontWeight: '600' },
  primaryButton: {
    borderRadius: 8, paddingVertical: 14, alignItems: 'center', marginBottom: 10,
    borderWidth: 1,
  },
  primaryButtonText: { color: '#fff', fontSize: 15, fontWeight: '600' },
  secondaryButton: {
    borderRadius: 8, paddingVertical: 14, alignItems: 'center', borderWidth: 1,
  },
  secondaryButtonText: { fontSize: 15, fontWeight: '600' },
  buttonDisabled: { opacity: 0.6 },
});

export default LoginScreen;
