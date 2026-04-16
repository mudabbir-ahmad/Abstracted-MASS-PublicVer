import React, { useState, useEffect } from 'react';
import {
  StyleSheet, View, Text, ScrollView, TouchableOpacity, Alert,
  ActivityIndicator, Switch, TextInput,
} from 'react-native';
import { useTheme } from '../services/ThemeContext';
import DatabaseService from '../services/DatabaseService';
import GoogleAUTH from '../AUTH/GoogleAUTH';
import NASAUTH from '../AUTH/NASAUTH';
import NASSetupInstructions from '../components/NASSetupInstructions';
import ServiceHealthIndicator from '../components/ServiceHealthIndicator';
import ServiceGlyph from '../components/ServiceGlyph';
import CheckIcon from '../../assets/icons/check.svg';

const SERVICES = {
  GOOGLE_PHOTOS: { name: 'Google Photos', type: 'GOOGLE_PHOTOS' },
  ICLOUD_PHOTOS: { name: 'iCloud Photos', type: 'ICLOUD_PHOTOS' },
  NAS: { name: 'NAS Storage', type: 'NAS' },
};
const ONBOARDING_STEPS = [
  { title: 'Choose Services', description: 'Select which photo services to connect (1-3)' },
  { title: 'Connect Services', description: 'Set up each selected service' },
  { title: 'Automatic Backup', description: 'Choose where new photos are backed up' },
];

const OnboardingScreen = ({ navigation, route }) => {
  const userId = route?.params?.userId;
  const { theme } = useTheme();

  useEffect(() => {
    if (userId == null) {
      navigation.replace('Login');
    }
  }, [userId, navigation]);

  const [currentStep, setCurrentStep] = useState(0);
  const [loading, setLoading] = useState(false);

  const [googleEnabled, setGoogleEnabled] = useState(false);
  const [iosEnabled, setIosEnabled] = useState(false);
  const [nasEnabled, setNasEnabled] = useState(false);

  const [googleConnected, setGoogleConnected] = useState(false);
  const [iosConnected, setIosConnected] = useState(false);
  const [nasConnected, setNasConnected] = useState(false);

  const [googleHealth, setGoogleHealth] = useState('inactive');
  const [iosHealth, setIosHealth] = useState('inactive');
  const [nasHealth, setNasHealth] = useState('inactive');

  const [nasHost, setNasHost] = useState('');
  const [nasPort, setNasPort] = useState('22');
  const [nasUsername, setNasUsername] = useState('');
  const [nasPassword, setNasPassword] = useState('');
  const [nasPhotoFolder, setNasPhotoFolder] = useState('/home/user/photos');

  const [autoBackupServices, setAutoBackupServices] = useState([]);

  const getConnectedServices = () => {
    const services = [];
    if (googleEnabled && googleConnected) services.push(SERVICES.GOOGLE_PHOTOS);
    if (iosEnabled && iosConnected) services.push(SERVICES.ICLOUD_PHOTOS);
    if (nasEnabled && nasConnected) services.push(SERVICES.NAS);
    return services;
  };

  const handleGoogleAuth = async () => {
    try {
      setLoading(true);
      setGoogleHealth('checking');
      const googleAuth = new GoogleAUTH();
      const result = await googleAuth.authenticate();

      await DatabaseService.linkAccount(userId, 'GOOGLE_PHOTOS', {
        accessToken: result.accessToken,
        refreshToken: result.refreshToken || null,
        expiresAt: googleAuth.expiresAt || Date.now() + 3600000,
        email: result.email || 'google-user',
      });

      setGoogleConnected(true);
      setGoogleHealth('healthy');
      Alert.alert('Success', 'Google Photos connected!');
    } catch (error) {
      console.error('Google auth error:', error);
      setGoogleHealth('error');
      Alert.alert('Error', 'Failed to connect Google Photos: ' + error.message);
    } finally {
      setLoading(false);
    }
  };

  const handleIosAuth = async () => {
    try {
      setLoading(true);
      setIosHealth('checking');
      await DatabaseService.linkAccount(userId, 'ICLOUD_PHOTOS', {
        status: 'placeholder',
        note: 'iCloud integration pending Apple API access',
      });
      setIosConnected(true);
      setIosHealth('healthy');
      Alert.alert('Info', 'iCloud Photos registered. Full integration coming soon.');
    } catch (error) {
      console.error('iCloud auth error:', error);
      setIosHealth('error');
      Alert.alert('Error', 'Failed to set up iCloud: ' + error.message);
    } finally {
      setLoading(false);
    }
  };

  const handleNasAuth = async () => {
    if (!nasHost.trim() || !nasUsername.trim() || !nasPassword.trim()) {
      Alert.alert('Error', 'Please fill in all NAS connection fields');
      return;
    }
    try {
      setLoading(true);
      setNasHealth('checking');
      const parsedNasPort = parseInt(nasPort, 10) || 22;
      const nasAuth = new NASAUTH();
      await nasAuth.authenticate(
        nasHost.trim(), parsedNasPort,
        nasUsername.trim(), nasPassword, nasPhotoFolder.trim()
      );
      await DatabaseService.linkAccount(userId, 'NAS', {
        host: nasHost.trim(),
        port: parsedNasPort,
        username: nasUsername.trim(),
        photoFolder: nasPhotoFolder.trim(),
      });
      setNasConnected(true);
      setNasHealth('healthy');
      Alert.alert('Success', 'NAS connected!');
    } catch (error) {
      console.error('NAS auth error:', error);
      setNasHealth('error');
      Alert.alert('Error', 'Failed to connect NAS: ' + error.message);
    } finally {
      setLoading(false);
    }
  };

  const toggleAutoBackup = (serviceType) => {
    setAutoBackupServices((prev) =>
      prev.includes(serviceType) ? prev.filter((s) => s !== serviceType) : [...prev, serviceType]
    );
  };

  const handleNext = async () => {
    if (currentStep === 0) {
      const any = googleEnabled || iosEnabled || nasEnabled;
      if (!any) { Alert.alert('Error', 'Please select at least one service'); return; }
      setCurrentStep(1);
    } else if (currentStep === 1) {
      const anyConnected =
        (googleEnabled && googleConnected) ||
        (iosEnabled && iosConnected) ||
        (nasEnabled && nasConnected);
      if (!anyConnected) { Alert.alert('Error', 'Please connect at least one service'); return; }
      setCurrentStep(2);
    } else if (currentStep === 2) {
      try {
        setLoading(true);
        await DatabaseService.setAutoBackupServices(userId, autoBackupServices);
        navigation.replace('MainTabs', { userId });
      } catch (error) {
        Alert.alert('Error', 'Failed to complete setup: ' + error.message);
      } finally {
        setLoading(false);
      }
    }
  };

  if (userId == null) {
    return (
      <View style={[styles.container, { backgroundColor: theme.background, justifyContent: 'center', alignItems: 'center' }]}>
        <ActivityIndicator size="large" color={theme.primary} />
      </View>
    );
  }

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <View style={styles.progressBar}>
        {ONBOARDING_STEPS.map((_, i) => (
          <View key={i} style={[styles.progressDot, { backgroundColor: i <= currentStep ? theme.primary : theme.border }]} />
        ))}
      </View>

      <ScrollView style={styles.content} showsVerticalScrollIndicator={false}>
        <View style={styles.header}>
          <Text style={[styles.stepLabel, { color: theme.primary }]}>Step {currentStep + 1} of {ONBOARDING_STEPS.length}</Text>
          <Text style={[styles.title, { color: theme.text }]}>{ONBOARDING_STEPS[currentStep].title}</Text>
          <Text style={[styles.description, { color: theme.textSecondary }]}>{ONBOARDING_STEPS[currentStep].description}</Text>
        </View>

        {currentStep === 0 && (
          <View style={styles.cardsContainer}>
            <ServiceToggleCard theme={theme} serviceType="GOOGLE_PHOTOS" name="Google Photos"
              description="Access your Google Photos library"
              enabled={googleEnabled} onToggle={() => setGoogleEnabled(!googleEnabled)} />
            <ServiceToggleCard theme={theme} serviceType="ICLOUD_PHOTOS" name="iCloud Photos"
              description="Access your iCloud photo library (placeholder)"
              enabled={iosEnabled} onToggle={() => setIosEnabled(!iosEnabled)} />
            <ServiceToggleCard theme={theme} serviceType="NAS" name="NAS Storage"
              description="Connect to your Ubuntu server via SFTP"
              enabled={nasEnabled} onToggle={() => setNasEnabled(!nasEnabled)} />

            {nasEnabled && <NASSetupInstructions />}
          </View>
        )}

        {currentStep === 1 && (
          <View style={styles.cardsContainer}>
            {googleEnabled && (
              <View style={[styles.configCard, { backgroundColor: theme.card, borderColor: theme.border }]}>
                <View style={styles.configHeader}>
                  <ServiceHealthIndicator status={googleHealth} size={10} />
                  <View style={styles.configIcon}>
                    <ServiceGlyph serviceType="GOOGLE_PHOTOS" size={24} />
                  </View>
                  <Text style={[styles.configTitle, { color: theme.text }]}>Google Photos</Text>
                  {googleConnected && (
                    <View style={styles.connectedRow}>
                      <CheckIcon width={12} height={12} color={theme.accent} />
                      <Text style={[styles.connectedBadge, { color: theme.accent }]}>Connected</Text>
                    </View>
                  )}
                </View>
                {!googleConnected && (
                  <TouchableOpacity
                    style={[styles.authButton, { backgroundColor: theme.primary }, loading && styles.buttonDisabled]}
                    onPress={handleGoogleAuth} disabled={loading}
                  >
                    {loading ? <ActivityIndicator color="#fff" /> : <Text style={styles.authButtonText}>Sign in with Google</Text>}
                  </TouchableOpacity>
                )}
              </View>
            )}

            {iosEnabled && (
              <View style={[styles.configCard, { backgroundColor: theme.card, borderColor: theme.border }]}>
                <View style={styles.configHeader}>
                  <ServiceHealthIndicator status={iosHealth} size={10} />
                  <View style={styles.configIcon}>
                    <ServiceGlyph serviceType="ICLOUD_PHOTOS" size={24} />
                  </View>
                  <Text style={[styles.configTitle, { color: theme.text }]}>iCloud Photos</Text>
                  {iosConnected && (
                    <View style={styles.connectedRow}>
                      <CheckIcon width={12} height={12} color={theme.accent} />
                      <Text style={[styles.connectedBadge, { color: theme.accent }]}>Connected</Text>
                    </View>
                  )}
                </View>
                {!iosConnected && (
                  <TouchableOpacity
                    style={[styles.authButton, { backgroundColor: '#333' }, loading && styles.buttonDisabled]}
                    onPress={handleIosAuth} disabled={loading}
                  >
                    {loading ? <ActivityIndicator color="#fff" /> : <Text style={styles.authButtonText}>Connect iCloud</Text>}
                  </TouchableOpacity>
                )}
              </View>
            )}

            {nasEnabled && (
              <View style={[styles.configCard, { backgroundColor: theme.card, borderColor: theme.border }]}>
                <View style={styles.configHeader}>
                  <ServiceHealthIndicator status={nasHealth} size={10} />
                  <View style={styles.configIcon}>
                    <ServiceGlyph serviceType="NAS" size={24} />
                  </View>
                  <Text style={[styles.configTitle, { color: theme.text }]}>NAS Storage</Text>
                  {nasConnected && (
                    <View style={styles.connectedRow}>
                      <CheckIcon width={12} height={12} color={theme.accent} />
                      <Text style={[styles.connectedBadge, { color: theme.accent }]}>Connected</Text>
                    </View>
                  )}
                </View>
                {!nasConnected && (
                  <>
                    <Text style={[styles.fieldLabel, { color: theme.textSecondary }]}>Server Address</Text>
                    <TextInput style={[styles.fieldInput, { backgroundColor: theme.inputBg, borderColor: theme.border, color: theme.text }]}
                      placeholder="192.168.1.100" value={nasHost} onChangeText={setNasHost} editable={!loading} placeholderTextColor={theme.textTertiary} />

                    <Text style={[styles.fieldLabel, { color: theme.textSecondary }]}>Port</Text>
                    <TextInput style={[styles.fieldInput, { backgroundColor: theme.inputBg, borderColor: theme.border, color: theme.text }]}
                      placeholder="22" value={nasPort} onChangeText={setNasPort} editable={!loading} keyboardType="numeric" placeholderTextColor={theme.textTertiary} />

                    <Text style={[styles.fieldLabel, { color: theme.textSecondary }]}>Username</Text>
                    <TextInput style={[styles.fieldInput, { backgroundColor: theme.inputBg, borderColor: theme.border, color: theme.text }]}
                      placeholder="SSH username" value={nasUsername} onChangeText={setNasUsername} editable={!loading} autoCapitalize="none" placeholderTextColor={theme.textTertiary} />

                    <Text style={[styles.fieldLabel, { color: theme.textSecondary }]}>Password</Text>
                    <TextInput style={[styles.fieldInput, { backgroundColor: theme.inputBg, borderColor: theme.border, color: theme.text }]}
                      placeholder="SSH password" value={nasPassword} onChangeText={setNasPassword} editable={!loading} secureTextEntry autoCapitalize="none" placeholderTextColor={theme.textTertiary} />

                    <Text style={[styles.fieldLabel, { color: theme.textSecondary }]}>Photos Folder</Text>
                    <TextInput style={[styles.fieldInput, { backgroundColor: theme.inputBg, borderColor: theme.border, color: theme.text }]}
                      placeholder="/home/user/photos" value={nasPhotoFolder} onChangeText={setNasPhotoFolder} editable={!loading} placeholderTextColor={theme.textTertiary} />

                    <TouchableOpacity
                      style={[styles.authButton, { backgroundColor: theme.accent }, loading && styles.buttonDisabled]}
                      onPress={handleNasAuth} disabled={loading}
                    >
                      {loading ? <ActivityIndicator color="#fff" /> : <Text style={styles.authButtonText}>Test & Connect</Text>}
                    </TouchableOpacity>
                  </>
                )}
              </View>
            )}
          </View>
        )}

        {currentStep === 2 && (
          <View style={styles.cardsContainer}>
            <View style={[styles.configCard, { backgroundColor: theme.card, borderColor: theme.border }]}>
              <Text style={[styles.checklistInfo, { color: theme.textSecondary }]}>
                Select which services new photos should automatically upload to. You can select multiple or none.
              </Text>

              {getConnectedServices().map((svc) => (
                <TouchableOpacity
                  key={svc.type}
                  style={[styles.checkRow, { borderBottomColor: theme.borderLight }]}
                  onPress={() => toggleAutoBackup(svc.type)}
                  activeOpacity={0.7}
                >
                  <View style={[
                    styles.checkbox,
                    { borderColor: theme.primary },
                    autoBackupServices.includes(svc.type) && { backgroundColor: theme.primary },
                  ]}>
                    {autoBackupServices.includes(svc.type) && <CheckIcon width={12} height={12} color="#fff" />}
                  </View>
                  <View style={styles.checkIcon}>
                    <ServiceGlyph serviceType={svc.type} size={18} />
                  </View>
                  <Text style={[styles.checkLabel, { color: theme.text }]}>{svc.name}</Text>
                </TouchableOpacity>
              ))}

              <TouchableOpacity
                style={[styles.checkRow, { borderBottomWidth: 0 }]}
                onPress={() => setAutoBackupServices([])}
                activeOpacity={0.7}
              >
                <View style={[
                  styles.checkbox,
                  { borderColor: theme.border },
                  autoBackupServices.length === 0 && { backgroundColor: theme.primary, borderColor: theme.primary },
                ]}>
                  {autoBackupServices.length === 0 && <CheckIcon width={12} height={12} color="#fff" />}
                </View>
                <Text style={[styles.checkLabel, { color: theme.text }]}>Don't automatically back up</Text>
              </TouchableOpacity>
            </View>
          </View>
        )}
      </ScrollView>

      <View style={[styles.footer, { borderTopColor: theme.border }]}>
        {currentStep > 0 ? (
          <TouchableOpacity style={[styles.backButton, { backgroundColor: theme.surface, borderColor: theme.border }]}
            onPress={() => setCurrentStep(currentStep - 1)} disabled={loading}>
            <Text style={[styles.backButtonText, { color: theme.textSecondary }]}>Back</Text>
          </TouchableOpacity>
        ) : (
          <View style={{ flex: 1 }} />
        )}
        <TouchableOpacity
          style={[styles.nextButton, { backgroundColor: theme.primary }, loading && styles.buttonDisabled]}
          onPress={handleNext} disabled={loading}
        >
          {loading ? <ActivityIndicator color="#fff" /> : (
            <Text style={styles.nextButtonText}>
              {currentStep === ONBOARDING_STEPS.length - 1 ? 'Get Started' : 'Next'}
            </Text>
          )}
        </TouchableOpacity>
      </View>
    </View>
  );
};

const ServiceToggleCard = ({ theme, serviceType, name, description, enabled, onToggle }) => (
  <View style={[styles.toggleCard, { backgroundColor: theme.card, borderColor: enabled ? theme.primary : theme.border }]}>
    <View style={styles.toggleCardContent}>
      <View style={styles.toggleIcon}>
        <ServiceGlyph serviceType={serviceType} size={28} />
      </View>
      <View style={styles.toggleInfo}>
        <Text style={[styles.toggleName, { color: theme.text }]}>{name}</Text>
        <Text style={[styles.toggleDescription, { color: theme.textSecondary }]}>{description}</Text>
      </View>
    </View>
    <Switch
      value={enabled}
      onValueChange={onToggle}
      trackColor={{ false: theme.border, true: '#a8dab5' }}
      thumbColor={enabled ? '#34a853' : '#f4f3f4'}
    />
  </View>
);

const styles = StyleSheet.create({
  container: { flex: 1 },
  progressBar: {
    flexDirection: 'row', justifyContent: 'center', gap: 8,
    paddingTop: 60, paddingBottom: 8,
  },
  progressDot: { width: 32, height: 4, borderRadius: 2 },
  content: { flex: 1, paddingHorizontal: 20 },
  header: { marginBottom: 24 },
  stepLabel: { fontSize: 12, fontWeight: '600', marginBottom: 6 },
  title: { fontSize: 26, fontWeight: '700', marginBottom: 6 },
  description: { fontSize: 14 },
  cardsContainer: { gap: 12 },
  toggleCard: {
    borderRadius: 12, padding: 16, flexDirection: 'row',
    justifyContent: 'space-between', alignItems: 'center', borderWidth: 1.5,
  },
  toggleCardContent: { flex: 1, flexDirection: 'row', alignItems: 'center' },
  toggleIcon: { marginRight: 14 },
  toggleInfo: { flex: 1 },
  toggleName: { fontSize: 15, fontWeight: '600', marginBottom: 2 },
  toggleDescription: { fontSize: 12 },
  configCard: { borderRadius: 12, padding: 16, borderWidth: 1 },
  configHeader: { flexDirection: 'row', alignItems: 'center', marginBottom: 12 },
  configIcon: { marginRight: 10 },
  configTitle: { fontSize: 16, fontWeight: '600', flex: 1 },
  connectedBadge: { fontSize: 13, fontWeight: '600' },
  connectedRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  authButton: { borderRadius: 8, paddingVertical: 12, alignItems: 'center', marginTop: 8 },
  authButtonText: { color: '#fff', fontSize: 14, fontWeight: '600' },
  fieldLabel: { fontSize: 12, fontWeight: '600', marginTop: 10, marginBottom: 4 },
  fieldInput: {
    borderWidth: 1, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 10, fontSize: 14,
  },
  checklistInfo: { fontSize: 13, marginBottom: 8 },
  checkRow: {
    flexDirection: 'row', alignItems: 'center', paddingVertical: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  checkbox: {
    width: 22, height: 22, borderRadius: 4, borderWidth: 2,
    justifyContent: 'center', alignItems: 'center', marginRight: 12,
  },
  checkIcon: { marginRight: 8 },
  checkLabel: { fontSize: 14, fontWeight: '500', flex: 1 },
  footer: {
    flexDirection: 'row', paddingHorizontal: 20, paddingVertical: 14,
    borderTopWidth: 1, gap: 12,
  },
  backButton: {
    flex: 1, paddingVertical: 12, borderRadius: 8, alignItems: 'center', borderWidth: 1,
  },
  backButtonText: { fontSize: 15, fontWeight: '600' },
  nextButton: { flex: 1, paddingVertical: 12, borderRadius: 8, alignItems: 'center' },
  nextButtonText: { fontSize: 15, fontWeight: '600', color: '#fff' },
  buttonDisabled: { opacity: 0.6 },
});

export default OnboardingScreen;

