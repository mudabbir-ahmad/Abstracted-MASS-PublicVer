import React, { useState, useCallback } from 'react';
import {
  StyleSheet, View, Text, ScrollView, TouchableOpacity, Switch, TextInput,
  Alert, ActivityIndicator,
} from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { useTheme } from '../services/ThemeContext';
import DatabaseService from '../services/DatabaseService';
import NASSetupInstructions from '../components/NASSetupInstructions';
import ServiceHealthIndicator from '../components/ServiceHealthIndicator';
import ServiceGlyph from '../components/ServiceGlyph';
import NASAUTH from '../AUTH/NASAUTH';
import GoogleAUTH from '../AUTH/GoogleAUTH';
import { clearStoredUserId } from '../services/AuthSession';
import CheckIcon from '../../assets/icons/check.svg';

const SERVICE_NAMES = { GOOGLE_PHOTOS: 'Google Photos', ICLOUD_PHOTOS: 'iCloud Photos', NAS: 'NAS Storage' };
const AUTO_BACKUP_SERVICES = [
  { type: 'GOOGLE_PHOTOS', name: 'Google Photos' },
  { type: 'ICLOUD_PHOTOS', name: 'iCloud Photos' },
  { type: 'NAS', name: 'NAS Storage' },
];

const SettingsScreen = ({ navigation, route }) => {
  const userId = route?.params?.userId;
  const { theme, themeName, setThemeName } = useTheme();
  const [loading, setLoading] = useState(false);
  const [accounts, setAccounts] = useState([]);
  const [autoBackup, setAutoBackup] = useState([]);
  const [nasOffload, setNasOffload] = useState(false);
  const [serviceHealth, setServiceHealth] = useState({});
  const [editingNas, setEditingNas] = useState(false);
  const [nasHost, setNasHost] = useState('');
  const [nasPort, setNasPort] = useState('22');
  const [nasUsername, setNasUsername] = useState('');
  const [nasPassword, setNasPassword] = useState('');
  const [nasPhotoFolder, setNasPhotoFolder] = useState('/home/user/photos');

  useFocusEffect(
    useCallback(() => {
      if (userId) loadData();
    }, [userId])
  );

  const loadData = async () => {
    try {
      const allAccounts = await DatabaseService.getAllLinkedAccounts(userId);
      setAccounts(allAccounts);
      const backup = await DatabaseService.getAutoBackupServices(userId);
      setAutoBackup(backup);

      const nasAcc = allAccounts.find((a) => a.service_type === 'NAS');
      if (nasAcc?.account_data) {
        setNasHost(nasAcc.account_data.host || '');
        setNasPort(String(nasAcc.account_data.port || 22));
        setNasUsername(nasAcc.account_data.username || '');
        setNasPhotoFolder(nasAcc.account_data.photoFolder || '/home/user/photos');
      }

      checkAllServiceHealth(allAccounts);
    } catch (err) {
      console.error('Error loading settings:', err);
    }
  };

  const checkAllServiceHealth = async (accs) => {
    const health = {};
    for (const acc of accs) {
      if (!acc.is_enabled) {
        health[acc.service_type] = 'inactive';
        continue;
      }
      health[acc.service_type] = 'checking';
      setServiceHealth((prev) => ({ ...prev, [acc.service_type]: 'checking' }));
      health[acc.service_type] = await checkSingleHealth(acc);
    }
    setServiceHealth(health);
  };

  const checkSingleHealth = async (acc) => {
    try {
      if (acc.service_type === 'GOOGLE_PHOTOS') {
        const gAuth = new GoogleAUTH();
        gAuth.accessToken = acc.account_data?.accessToken;
        gAuth.refreshToken = acc.account_data?.refreshToken;
        gAuth.expiresAt = acc.account_data?.expiresAt || 0;
        const info = await gAuth.getUserInfo();
        return info?.email ? 'healthy' : 'error';
      }
      if (acc.service_type === 'NAS') {
        const nasAuth = new NASAUTH();
        const d = acc.account_data || {};
        await nasAuth.authenticate(d.host, d.port, d.username, d.password, d.photoFolder);
        await nasAuth.revokeAccess();
        return 'healthy';
      }
      if (acc.service_type === 'ICLOUD_PHOTOS') {
        return 'healthy';
      }
      return 'inactive';
    } catch {
      return 'error';
    }
  };

  const updateServiceHealth = (serviceType, status) => {
    setServiceHealth((prev) => ({ ...prev, [serviceType]: status }));
  };

  const recheckHealth = async (acc) => {
    updateServiceHealth(acc.service_type, 'checking');
    const status = await checkSingleHealth(acc);
    updateServiceHealth(acc.service_type, status);
  };

  const toggleService = async (accountId, currentEnabled) => {
    try {
      await DatabaseService.toggleAccountEnabled(accountId, !currentEnabled);
      await loadData();
    } catch {
      Alert.alert('Error', 'Failed to update service');
    }
  };

  const deleteAccount = (acc) => {
    Alert.alert(
      'Delete Service',
      `Remove ${getServiceName(acc.service_type)} from your account? This cannot be undone.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            try {
              await DatabaseService.removeLinkedAccount(acc.id);
              setServiceHealth((prev) => {
                const next = { ...prev };
                delete next[acc.service_type];
                return next;
              });
              await loadData();
              Alert.alert('Deleted', `${getServiceName(acc.service_type)} has been removed.`);
            } catch {
              Alert.alert('Error', 'Failed to remove service');
            }
          },
        },
      ]
    );
  };

  const reauthenticateService = async (acc) => {
    setLoading(true);
    try {
      if (acc.service_type === 'GOOGLE_PHOTOS') {
        const gAuth = new GoogleAUTH();
        const result = await gAuth.authenticate();
        await DatabaseService.linkAccount(userId, 'GOOGLE_PHOTOS', {
          accessToken: result.accessToken,
          refreshToken: result.refreshToken || null,
          expiresAt: gAuth.expiresAt || Date.now() + 3600000,
          email: result.email || 'google-user',
        });
        Alert.alert('Success', 'Google Photos re-authenticated!');
      } else if (acc.service_type === 'ICLOUD_PHOTOS') {
        await DatabaseService.linkAccount(userId, 'ICLOUD_PHOTOS', {
          status: 'placeholder',
          note: 'iCloud integration pending Apple API access',
        });
        Alert.alert('Info', 'iCloud Photos re-registered (placeholder).');
      } else if (acc.service_type === 'NAS') {
        setEditingNas(true);
        setLoading(false);
        return;
      }
      await loadData();
    } catch (error) {
      Alert.alert('Error', 'Re-authentication failed: ' + error.message);
    } finally {
      setLoading(false);
    }
  };

  const toggleAutoBackup = async (serviceType) => {
    const updated = autoBackup.includes(serviceType)
      ? autoBackup.filter((s) => s !== serviceType)
      : [...autoBackup, serviceType];
    setAutoBackup(updated);
    try {
      await DatabaseService.setAutoBackupServices(userId, updated);
    } catch (err) {
      console.error('Error saving auto backup:', err);
    }
  };

  const saveNasConfig = async () => {
    if (!nasHost.trim() || !nasUsername.trim() || !nasPassword.trim()) {
      Alert.alert('Error', 'Please fill in all NAS fields');
      return;
    }
    setLoading(true);
    try {
      const nasAuth = new NASAUTH();
      const parsedNasPort = parseInt(nasPort, 10) || 22;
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
      setEditingNas(false);
      await loadData();
      Alert.alert('Success', 'NAS configuration updated');
    } catch (err) {
      Alert.alert('Error', 'Failed to update NAS: ' + err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleLogout = () => {
    Alert.alert('Logout', 'Are you sure you want to sign out?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Sign Out',
        style: 'destructive',
        onPress: async () => {
          await clearStoredUserId();
          navigation.replace('Login');
        },
      },
    ]);
  };

  const getServiceName = (type) =>
    (SERVICE_NAMES[type] || type);

  const themeOptions = [
    { key: 'light', label: 'Light', desc: 'Standard light mode' },
    { key: 'dark', label: 'Dark', desc: 'Dark mode for low light' },
    { key: 'liquidGlass', label: 'Liquid Glass', desc: 'iOS-style frosted glass' },
  ];

  const hasNasConnected = accounts.some((a) => a.service_type === 'NAS' && a.is_enabled);

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <View style={[styles.header, { backgroundColor: theme.background, borderBottomColor: theme.border }]}>
        <TouchableOpacity onPress={() => navigation.goBack()}>
          <Text style={[styles.backArrow, { color: theme.text }]}>←</Text>
        </TouchableOpacity>
        <Text style={[styles.headerTitle, { color: theme.text }]}>Settings</Text>
        <View style={{ width: 32 }} />
      </View>

      <ScrollView style={styles.scrollContent} showsVerticalScrollIndicator={false}>
        <Text style={[styles.sectionTitle, { color: theme.textSecondary }]}>APPEARANCE</Text>
        <View style={[styles.card, { backgroundColor: theme.card, borderColor: theme.border }]}>
          {themeOptions.map((opt) => (
            <TouchableOpacity
              key={opt.key}
              style={[
                styles.themeRow,
                themeName === opt.key && { backgroundColor: theme.cardActive },
                { borderBottomColor: theme.borderLight },
              ]}
              onPress={() => setThemeName(opt.key)}
            >
              <View style={styles.themeInfo}>
                <Text style={[styles.themeName, { color: theme.text }]}>{opt.label}</Text>
                <Text style={[styles.themeDesc, { color: theme.textSecondary }]}>{opt.desc}</Text>
              </View>
              <View style={[styles.radio, themeName === opt.key && { borderColor: theme.primary, backgroundColor: theme.primary }]} />
            </TouchableOpacity>
          ))}
        </View>

        <Text style={[styles.sectionTitle, { color: theme.textSecondary }]}>SERVICES</Text>
        <View style={[styles.card, { backgroundColor: theme.card, borderColor: theme.border }]}>
          {accounts.length === 0 ? (
            <View style={styles.emptyRow}>
              <Text style={[styles.emptyText, { color: theme.textSecondary }]}>
                No services connected. Go to onboarding to add services.
              </Text>
            </View>
          ) : (
            accounts.map((acc) => {
              const health = serviceHealth[acc.service_type] || (acc.is_enabled ? 'checking' : 'inactive');
              return (
                <View key={acc.id}>
                  <View style={[styles.serviceRow, { borderBottomColor: theme.borderLight }]}>
                    <TouchableOpacity onPress={() => recheckHealth(acc)} activeOpacity={0.6}>
                      <ServiceHealthIndicator status={health} size={10} />
                    </TouchableOpacity>
                    <View style={styles.serviceIcon}>
                      <ServiceGlyph serviceType={acc.service_type} size={22} />
                    </View>
                    <View style={styles.serviceInfo}>
                      <Text style={[styles.serviceName, { color: theme.text }]}>
                        {getServiceName(acc.service_type)}
                      </Text>
                      <Text style={[styles.serviceStatus, { color: acc.is_enabled ? theme.accent : theme.textTertiary }]}>
                        {acc.is_enabled ? 'Enabled' : 'Disabled'}
                      </Text>
                    </View>
                    <Switch
                      value={!!acc.is_enabled}
                      onValueChange={() => toggleService(acc.id, acc.is_enabled)}
                      trackColor={{ false: theme.border, true: '#a8dab5' }}
                      thumbColor={acc.is_enabled ? theme.accent : '#f4f3f4'}
                    />
                  </View>
                  <View style={[styles.serviceActions, { borderBottomColor: theme.borderLight }]}>
                    {acc.service_type === 'NAS' && acc.is_enabled && (
                      <TouchableOpacity
                        style={[styles.actionBtn, { borderColor: theme.border }]}
                        onPress={() => setEditingNas(!editingNas)}
                      >
                        <Text style={[styles.actionBtnText, { color: theme.primary }]}>Edit</Text>
                      </TouchableOpacity>
                    )}
                    <TouchableOpacity
                      style={[styles.actionBtn, { borderColor: theme.border }]}
                      onPress={() => reauthenticateService(acc)}
                      disabled={loading}
                    >
                      <Text style={[styles.actionBtnText, { color: theme.primary }]}>
                        {loading ? '...' : 'Re-auth'}
                      </Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={[styles.actionBtn, { borderColor: theme.danger }]}
                      onPress={() => deleteAccount(acc)}
                    >
                      <Text style={[styles.actionBtnText, { color: theme.danger }]}>Delete</Text>
                    </TouchableOpacity>
                  </View>
                </View>
              );
            })
          )}
        </View>

        {editingNas && (
          <View style={[styles.card, { backgroundColor: theme.card, borderColor: theme.border }]}>
            <Text style={[styles.cardTitle, { color: theme.text }]}>Edit NAS Configuration</Text>
            <Text style={[styles.fieldLabel, { color: theme.textSecondary }]}>Server Address</Text>
            <TextInput style={[styles.fieldInput, { backgroundColor: theme.inputBg, borderColor: theme.border, color: theme.text }]}
              value={nasHost} onChangeText={setNasHost} placeholder="192.168.1.100" placeholderTextColor={theme.textTertiary} />
            <Text style={[styles.fieldLabel, { color: theme.textSecondary }]}>Port</Text>
            <TextInput style={[styles.fieldInput, { backgroundColor: theme.inputBg, borderColor: theme.border, color: theme.text }]}
              value={nasPort} onChangeText={setNasPort} keyboardType="numeric" placeholderTextColor={theme.textTertiary} />
            <Text style={[styles.fieldLabel, { color: theme.textSecondary }]}>Username</Text>
            <TextInput style={[styles.fieldInput, { backgroundColor: theme.inputBg, borderColor: theme.border, color: theme.text }]}
              value={nasUsername} onChangeText={setNasUsername} autoCapitalize="none" placeholderTextColor={theme.textTertiary} />
            <Text style={[styles.fieldLabel, { color: theme.textSecondary }]}>Password</Text>
            <TextInput style={[styles.fieldInput, { backgroundColor: theme.inputBg, borderColor: theme.border, color: theme.text }]}
              value={nasPassword} onChangeText={setNasPassword} secureTextEntry autoCapitalize="none" placeholder="Enter password" placeholderTextColor={theme.textTertiary} />
            <Text style={[styles.fieldLabel, { color: theme.textSecondary }]}>Photos Folder</Text>
            <TextInput style={[styles.fieldInput, { backgroundColor: theme.inputBg, borderColor: theme.border, color: theme.text }]}
              value={nasPhotoFolder} onChangeText={setNasPhotoFolder} placeholderTextColor={theme.textTertiary} />
            <TouchableOpacity style={[styles.saveButton, { backgroundColor: theme.primary }]} onPress={saveNasConfig} disabled={loading}>
              {loading ? <ActivityIndicator color="#fff" /> : <Text style={styles.saveButtonText}>Save Configuration</Text>}
            </TouchableOpacity>
          </View>
        )}

        <NASSetupInstructions />

        {hasNasConnected && (
          <>
            <Text style={[styles.sectionTitle, { color: theme.textSecondary }]}>NAS OFFLOADING</Text>
            <View style={[styles.card, { backgroundColor: theme.card, borderColor: theme.border }]}>
              <View style={styles.serviceRow}>
                <View style={styles.serviceIcon}>
                  <ServiceGlyph serviceType="GOOGLE_PHOTOS" size={22} />
                </View>
                <View style={styles.serviceInfo}>
                  <Text style={[styles.serviceName, { color: theme.text }]}>Offload Google Photos to NAS</Text>
                  <Text style={[styles.serviceStatus, { color: theme.textSecondary }]}>
                    Fetch Google Photos data through NAS server
                  </Text>
                </View>
                <Switch
                  value={nasOffload}
                  onValueChange={setNasOffload}
                  trackColor={{ false: theme.border, true: '#a8dab5' }}
                  thumbColor={nasOffload ? theme.accent : '#f4f3f4'}
                />
              </View>
            </View>
          </>
        )}

        <Text style={[styles.sectionTitle, { color: theme.textSecondary }]}>AUTOMATIC BACKUP</Text>
        <View style={[styles.card, { backgroundColor: theme.card, borderColor: theme.border }]}>
          <Text style={[styles.cardSubtext, { color: theme.textSecondary }]}>
            New photos from your device will be automatically uploaded to the selected services.
          </Text>
          {AUTO_BACKUP_SERVICES.map((svc) => {
            const isConnected = accounts.some((a) => a.service_type === svc.type && a.is_enabled);
            return (
              <TouchableOpacity
                key={svc.type}
                style={[styles.checkRow, { borderBottomColor: theme.borderLight }]}
                onPress={() => isConnected && toggleAutoBackup(svc.type)}
                disabled={!isConnected}
                activeOpacity={0.7}
              >
                <View style={[
                  styles.checkbox,
                  { borderColor: isConnected ? theme.primary : theme.border },
                  autoBackup.includes(svc.type) && { backgroundColor: theme.primary, borderColor: theme.primary },
                ]}>
                  {autoBackup.includes(svc.type) && <CheckIcon width={12} height={12} color="#fff" />}
                </View>
                <View style={styles.checkIcon}>
                  <ServiceGlyph serviceType={svc.type} size={18} />
                </View>
                <Text style={[
                  styles.checkLabel,
                  { color: isConnected ? theme.text : theme.textTertiary },
                ]}>
                  {svc.name}
                </Text>
                {!isConnected && (
                  <Text style={[styles.notConnected, { color: theme.textTertiary }]}>Not connected</Text>
                )}
              </TouchableOpacity>
            );
          })}
          <TouchableOpacity
            style={[styles.checkRow, { borderBottomWidth: 0 }]}
            onPress={() => {
              setAutoBackup([]);
              DatabaseService.setAutoBackupServices(userId, []).catch((err) => {
                console.error('Error saving auto backup:', err);
              });
            }}
            activeOpacity={0.7}
          >
            <View style={[
              styles.checkbox,
              { borderColor: theme.border },
              autoBackup.length === 0 && { backgroundColor: theme.primary, borderColor: theme.primary },
            ]}>
              {autoBackup.length === 0 && <CheckIcon width={12} height={12} color="#fff" />}
            </View>
            <Text style={[styles.checkLabel, { color: theme.text, marginLeft: 0 }]}>
              Don't automatically back up
            </Text>
          </TouchableOpacity>
        </View>

        <TouchableOpacity
          style={[styles.logoutButton, { borderColor: theme.danger }]}
          onPress={handleLogout}
        >
          <Text style={[styles.logoutText, { color: theme.danger }]}>Sign Out</Text>
        </TouchableOpacity>

        <View style={{ height: 40 }} />
      </ScrollView>
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: 16, paddingTop: 52, paddingBottom: 12,
    borderBottomWidth: 1,
  },
  backArrow: { fontSize: 24 },
  headerTitle: { fontSize: 18, fontWeight: '700' },
  scrollContent: { flex: 1, paddingHorizontal: 16 },
  sectionTitle: { fontSize: 12, fontWeight: '700', marginTop: 24, marginBottom: 8, letterSpacing: 0.5 },
  card: {
    borderRadius: 12, borderWidth: 1, overflow: 'hidden', marginBottom: 4,
  },
  cardTitle: { fontSize: 15, fontWeight: '600', padding: 14, paddingBottom: 4 },
  cardSubtext: { fontSize: 12, paddingHorizontal: 14, paddingTop: 10, paddingBottom: 4 },
  themeRow: {
    flexDirection: 'row', alignItems: 'center', paddingHorizontal: 14, paddingVertical: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  themeInfo: { flex: 1 },
  themeName: { fontSize: 14, fontWeight: '600', marginBottom: 2 },
  themeDesc: { fontSize: 12 },
  radio: {
    width: 20, height: 20, borderRadius: 10, borderWidth: 2, borderColor: '#dadce0',
  },
  serviceRow: {
    flexDirection: 'row', alignItems: 'center', paddingHorizontal: 14, paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  serviceIcon: { marginRight: 8 },
  serviceInfo: { flex: 1 },
  serviceName: { fontSize: 14, fontWeight: '600', marginBottom: 2 },
  serviceStatus: { fontSize: 12 },
  serviceActions: {
    flexDirection: 'row', paddingHorizontal: 14, paddingVertical: 8, gap: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  actionBtn: {
    borderWidth: 1, borderRadius: 6, paddingHorizontal: 12, paddingVertical: 5,
  },
  actionBtnText: { fontSize: 12, fontWeight: '600' },
  emptyRow: { padding: 16 },
  emptyText: { fontSize: 13, textAlign: 'center' },
  fieldLabel: { fontSize: 12, fontWeight: '600', marginTop: 10, marginBottom: 4, paddingHorizontal: 14 },
  fieldInput: {
    borderWidth: 1, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 10,
    fontSize: 14, marginHorizontal: 14,
  },
  saveButton: {
    borderRadius: 8, paddingVertical: 12, alignItems: 'center', margin: 14,
  },
  saveButtonText: { color: '#fff', fontSize: 14, fontWeight: '600' },
  checkRow: {
    flexDirection: 'row', alignItems: 'center', paddingHorizontal: 14, paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  checkbox: {
    width: 22, height: 22, borderRadius: 4, borderWidth: 2,
    justifyContent: 'center', alignItems: 'center', marginRight: 12,
  },
  checkIcon: { marginRight: 8 },
  checkLabel: { fontSize: 14, fontWeight: '500', flex: 1 },
  notConnected: { fontSize: 11 },
  logoutButton: {
    borderWidth: 1.5, borderRadius: 8, paddingVertical: 14,
    alignItems: 'center', marginTop: 24,
  },
  logoutText: { fontSize: 15, fontWeight: '600' },
});

export default SettingsScreen;

