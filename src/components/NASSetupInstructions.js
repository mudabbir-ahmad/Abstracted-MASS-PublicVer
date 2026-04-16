import React, { useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { useTheme } from '../services/ThemeContext';
import NasIcon from '../../assets/icons/nas.svg';

const NASSetupInstructions = () => {
  const { theme } = useTheme();
  const [expanded, setExpanded] = useState(false);

  return (
    <View style={[styles.container, { backgroundColor: theme.card, borderColor: theme.border }]}>
      <TouchableOpacity
        style={styles.header}
        onPress={() => setExpanded(!expanded)}
        activeOpacity={0.7}
      >
        <View style={styles.headerLabel}>
          <NasIcon width={16} height={16} />
          <Text style={[styles.headerText, { color: theme.text }]}>
            How to set up a NAS for photo storage
          </Text>
        </View>
        <Text style={[styles.arrow, { color: theme.textSecondary }]}>
          {expanded ? '^' : 'v'}
        </Text>
      </TouchableOpacity>

      {expanded && (
        <View style={styles.body}>
          <Text style={[styles.stepTitle, { color: theme.primary }]}>What this is</Text>
          <Text style={[styles.stepText, { color: theme.textSecondary }]}>
            The app talks to your machine as a REST “NAS client”: photos live in a vault on the Node server (base64 + JSON metadata), not over SFTP directory listing. Host, port, username, and password open a session and choose which vault file your media is stored in.
          </Text>

          <Text style={[styles.stepTitle, { color: theme.primary }]}>Prerequisites</Text>
          <Text style={[styles.stepText, { color: theme.textSecondary }]}>
            • Node.js on the machine running the backend{'\n'}
            • A reachable URL for that backend (LAN IP or tunnel){'\n'}
            • Same host/username pair always maps to the same on-disk vault
          </Text>

          <Text style={[styles.stepTitle, { color: theme.primary }]}>Step 1: Run the backend</Text>
          <Text style={[styles.stepText, { color: theme.textSecondary }]}>
            From the ServerFiles folder:{'\n\n'}
            npm install{'\n'}
            npm start{'\n\n'}
            Optional: set JWT_SECRET and JSON_BODY_LIMIT in .env for production.
          </Text>

          <Text style={[styles.stepTitle, { color: theme.primary }]}>Step 2: Connect from the app</Text>
          <Text style={[styles.stepText, { color: theme.textSecondary }]}>
            Enter the backend host (e.g. your PC LAN IP), port 22 is accepted for compatibility, username, password, and a folder label if shown — listing uses the REST vault (CRUDL), not that path on disk. Set EXPO_PUBLIC_BACKEND_URL so the app points at http://YOUR_IP:3001.
          </Text>

          <Text style={[styles.stepTitle, { color: theme.primary }]}>API shape</Text>
          <Text style={[styles.stepText, { color: theme.textSecondary }]}>
            POST /api/nas/sessions → JWT. Then GET/POST/PUT/DELETE /api/nas/media for list/create/read/update/delete. Metadata you send on create is returned on read and used by the app for sorting and the detail drawer.
          </Text>
        </View>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    borderRadius: 12,
    borderWidth: 1,
    overflow: 'hidden',
    marginTop: 8,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 14,
  },
  headerLabel: { flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1, marginRight: 8 },
  headerText: { fontSize: 13, fontWeight: '600', flex: 1, marginRight: 8 },
  arrow: { fontSize: 12 },
  body: { paddingHorizontal: 14, paddingBottom: 14 },
  stepTitle: { fontSize: 13, fontWeight: '700', marginTop: 12, marginBottom: 4 },
  stepText: { fontSize: 12, lineHeight: 18 },
});

export default NASSetupInstructions;

