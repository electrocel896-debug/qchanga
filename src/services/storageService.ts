import { Platform } from "react-native";
import type { ImagePickerAsset } from "expo-image-picker";

type UploadJobImageInput = {
  clientId: string;
  localUri: string;
  index: number;
};

type UploadProfileImageInput = {
  userId: string;
  asset: ImagePickerAsset;
  kind: "profile-photo" | "dni" | "dni-back" | "selfie";
  onProgress?: (progress: number) => void;
};

const cloudName = process.env.EXPO_PUBLIC_CLOUDINARY_CLOUD_NAME;
const uploadPreset = process.env.EXPO_PUBLIC_CLOUDINARY_UPLOAD_PRESET;

const getFileExtension = (localUri?: string | null, fileName?: string | null) =>
  (fileName || localUri || "").split(".").pop()?.split("?")[0]?.toLowerCase() || "jpg";

const getMimeType = (extension: string) => {
  switch (extension) {
    case "png":
      return "image/png";
    case "webp":
      return "image/webp";
    case "heic":
    case "heif":
      return "image/heic";
    default:
      return "image/jpeg";
  }
};

const buildCloudinaryAssetFile = (asset: ImagePickerAsset, name: string, contentType: string) => {
  console.log("image:asset", asset);
  console.log("image:uri", asset.uri);

  if (Platform.OS === "web" && asset.file) {
    console.log("upload:web:file", {
      name: asset.file.name,
      size: asset.file.size,
      type: asset.file.type,
    });

    if (asset.file.size <= 0) {
      throw new Error("La imagen no se pudo procesar correctamente");
    }

    return asset.file;
  }

  if (!asset.uri || asset.uri.trim().length === 0) {
    throw new Error("La imagen seleccionada no tiene una URI valida.");
  }

  return {
    uri: asset.uri,
    type: contentType,
    name,
  } as any;
};

export const storageService = {
  async uploadJobImage({ clientId, localUri, index }: UploadJobImageInput) {
    if (!cloudName || !uploadPreset) {
      throw new Error("Faltan las variables publicas de Cloudinary.");
    }

    const extension = getFileExtension(localUri);
    const formData = new FormData();

    formData.append(
      "file",
      {
        uri: localUri,
        type: getMimeType(extension),
        name: `${clientId}-${Date.now()}-${index}.${extension}`,
      } as any,
    );
    formData.append("upload_preset", uploadPreset);
    formData.append("folder", `jobs/${clientId}`);

    const response = await fetch(`https://api.cloudinary.com/v1_1/${cloudName}/image/upload`, {
      method: "POST",
      body: formData,
    });

    const result = await response.json();

    if (!response.ok) {
      const message =
        typeof result?.error?.message === "string" ? result.error.message : "No se pudo subir la imagen.";
      throw new Error(message);
    }

    if (typeof result?.secure_url !== "string") {
      throw new Error("Cloudinary no devolvio una URL valida.");
    }

    return result.secure_url;
  },

  async uploadProfileImage({ userId, asset, kind, onProgress }: UploadProfileImageInput) {
    console.log("cloudName", cloudName);
    console.log("uploadPreset", uploadPreset ? "presente" : "faltante");
    console.log("kind", kind);
    console.log("uri", asset.uri);

    if (!cloudName || !uploadPreset) {
      throw new Error("Faltan las variables publicas de Cloudinary.");
    }

    const extension = getFileExtension(asset.uri, asset.fileName);
    const contentType = asset.mimeType || asset.file?.type || getMimeType(extension);
    const storageKind = kind === "dni" ? "dni-photo" : kind === "dni-back" ? "dni-back-photo" : kind;
    const fileName = `${userId}-${storageKind}-${Date.now()}.${extension}`;
    const formData = new FormData();

    onProgress?.(0);

    formData.append("file", buildCloudinaryAssetFile(asset, fileName, contentType));
    formData.append("upload_preset", uploadPreset);
    formData.append("folder", `users/${userId}/profile`);

    const response = await fetch(`https://api.cloudinary.com/v1_1/${cloudName}/image/upload`, {
      method: "POST",
      body: formData,
    });

    console.log("status HTTP", response.status);

    const result = await response.json();

    if (!response.ok) {
      console.error("respuesta de Cloudinary si falla", result);
      const message =
        typeof result?.error?.message === "string" ? result.error.message : "No se pudo subir la imagen.";
      throw new Error(message);
    }

    if (typeof result?.secure_url !== "string") {
      console.error("respuesta de Cloudinary si falla", result);
      throw new Error("Cloudinary no devolvio una URL valida.");
    }

    console.log("upload:success", result.secure_url);
    onProgress?.(100);

    return result.secure_url;
  },
};
