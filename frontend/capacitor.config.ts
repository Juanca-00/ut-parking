import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'mx.utparking.app',
  appName: 'UT Parking',
  webDir: 'www',
  backgroundColor: '#16191f',
  ios: {
    contentInset: 'never',
    backgroundColor: '#16191f'
  }
};

export default config;
