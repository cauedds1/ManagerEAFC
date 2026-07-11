import { useState, useRef } from "react";
import { getEffectiveToken } from "@/lib/authToken";

export interface ImageUploadState {
  previewUrl: string | null;
  objectPath: string | null;
  objectKey: string | null;
  isUploading: boolean;
  error: string | null;
  pendingFile: { file: File; localUrl: string } | null;
}

export interface UseImageUploadReturn extends ImageUploadState {
  inputRef: React.RefObject<HTMLInputElement | null>;
  openPicker: () => void;
  handleFileSelect: (file: File) => void;
  confirmCrop: (croppedBlob: Blob, croppedPreviewUrl: string) => Promise<void>;
  cancelCrop: () => void;
  reset: () => void;
}

export function useImageUpload(): UseImageUploadReturn {
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [objectPath, setObjectPath] = useState<string | null>(null);
  const [objectKey, setObjectKey] = useState<string | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pendingFile, setPendingFile] = useState<{ file: File; localUrl: string } | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const openPicker = () => inputRef.current?.click();

  const handleFileSelect = (file: File) => {
    if (!file.type.startsWith("image/")) {
      setError("Apenas imagens são permitidas.");
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setError("A imagem deve ter no máximo 10 MB.");
      return;
    }
    setError(null);
    setObjectPath(null);
    setPreviewUrl(null);
    setPendingFile({ file, localUrl: URL.createObjectURL(file) });
  };

  const confirmCrop = async (croppedBlob: Blob, croppedPreviewUrl: string) => {
    setPendingFile(null);
    setPreviewUrl(croppedPreviewUrl);
    setIsUploading(true);
    setError(null);
    try {
      const fileName = pendingFile?.file.name ?? "image.jpg";
      const form = new FormData();
      form.append("file", croppedBlob, fileName);
      const res = await fetch("/api/storage/uploads/file?folder=noticias", {
        method: "POST",
        headers: { ...(getEffectiveToken() ? { Authorization: `Bearer ${getEffectiveToken()}` } : {}) },
        body: form,
      });
      if (!res.ok) throw new Error("Falha no upload da imagem");
      const { url, key } = (await res.json()) as { url: string; key?: string };
      if (!url) throw new Error("URL não retornada pelo servidor");
      setObjectPath(url);
      setObjectKey(key ?? null);
    } catch {
      setError("Erro no upload da imagem. Tente novamente.");
      setPreviewUrl(null);
    } finally {
      setIsUploading(false);
    }
  };

  const cancelCrop = () => {
    setPendingFile(null);
    if (inputRef.current) inputRef.current.value = "";
  };

  const reset = () => {
    setPreviewUrl(null);
    setObjectPath(null);
    setObjectKey(null);
    setError(null);
    setPendingFile(null);
    if (inputRef.current) inputRef.current.value = "";
  };

  return {
    previewUrl,
    objectPath,
    objectKey,
    isUploading,
    error,
    pendingFile,
    inputRef,
    openPicker,
    handleFileSelect,
    confirmCrop,
    cancelCrop,
    reset,
  };
}
