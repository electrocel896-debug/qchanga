# QCHANGA Dev Server

Servidor local para probar Sumsub Sandbox sin desplegar Firebase Functions ni activar Blaze.

## Configuracion

Usa variables desde `functions/.env`:

```text
SUMSUB_APP_TOKEN=...
SUMSUB_SECRET_KEY=...
SUMSUB_LEVEL_NAME=QCHANGA-DNI-SELFIE
SUMSUB_BASE_URL=https://api.sumsub.com
FIREBASE_SERVICE_ACCOUNT_JSON=...
# o
FIREBASE_SERVICE_ACCOUNT_PATH=C:\ruta\local\firebase-service-account.json
```

No commitear service accounts. Si una clave Firebase Admin ya estuvo versionada, revocarla/rotarla en Google Cloud IAM antes de usar el proyecto en producción.

## Iniciar backend local

```powershell
cd C:\Users\Esteban\OneDrive\Desktop\QChanga
npm.cmd run dev:sumsub
```

Por defecto escucha en `http://0.0.0.0:5055`.

## Configurar app Expo

En `.env` del proyecto principal, usar la IP LAN de la PC:

```text
EXPO_PUBLIC_SUMSUB_DEV_API_URL=http://TU_IP_LAN:5055
```

Ejemplo:

```text
EXPO_PUBLIC_SUMSUB_DEV_API_URL=http://192.168.1.50:5055
```

Luego iniciar Expo:

```powershell
npx.cmd expo start
```

El frontend manda el Firebase ID token al backend local. El backend local usa ese token para obtener el `uid`; la Secret Key de Sumsub nunca se expone en Expo.
