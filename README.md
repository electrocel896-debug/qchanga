# Q'CHANGA

Base scaffold del MVP mobile para el marketplace de servicios Q'CHANGA.

## Stack

- Expo + React Native
- TypeScript
- Firebase Authentication
- Cloud Firestore
- Firebase Storage
- React Navigation
- React Hook Form + Zod

## Primer arranque

1. Instalar dependencias con `npm install`
2. Copiar `.env.example` a `.env`
3. Completar credenciales de Firebase
4. Ejecutar `npm run start`

## Seguridad de credenciales

No commitear service accounts ni claves privadas. Si una clave de Firebase Admin estuvo en el repositorio, revocarla/rotarla desde Google Cloud IAM antes de publicar la app.

El dev-server debe usar credenciales por variable `FIREBASE_SERVICE_ACCOUNT_JSON` o por archivo local apuntado por `FIREBASE_SERVICE_ACCOUNT_PATH`. Ese archivo local debe quedar fuera de Git.

## Árbol principal

```text
QChanga/
├── App.tsx
├── app.json
├── package.json
├── tsconfig.json
├── .env.example
└── src/
    ├── components/
    ├── config/
    ├── constants/
    ├── hooks/
    ├── navigation/
    ├── providers/
    ├── screens/
    ├── services/
    ├── theme/
    ├── types/
    └── validation/
```
