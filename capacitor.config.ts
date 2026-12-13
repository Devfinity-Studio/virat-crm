import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  "appId": "com.devfinity.viratcrm",
  "appName": "VBPL",
  "webDir": "out",
  "server": {
    "url": "https://crm.viratbioplaantec.com",
    "cleartext": true,
    "errorPath": "error.html",
    "allowNavigation": [
      "crm.viratbioplaantec.com",
      "*.viratbioplaantec.com"
    ]
  }
}

export default config;
