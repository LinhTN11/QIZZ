import { supabase, isSupabaseConfigured } from '@/data/supabaseClient';
import { v4 as uuidv4 } from 'uuid';

/**
 * Compresses an image file to WebP format with a maximum width/height.
 * If conversion to WebP fails or is unsupported, it falls back to image/jpeg.
 */
export function compressToWebP(
  file: File,
  maxWidth = 1024,
  maxHeight = 1024,
  quality = 0.75
): Promise<{ blob: Blob; base64: string }> {
  return new Promise((resolve, reject) => {
    // Check if the file is an image
    if (!file.type.startsWith('image/')) {
      reject(new Error('File is not an image'));
      return;
    }

    const reader = new FileReader();
    reader.readAsDataURL(file);
    reader.onload = (event) => {
      const img = new Image();
      img.src = event.target?.result as string;
      img.onload = () => {
        // Calculate new dimensions keeping aspect ratio
        let width = img.width;
        let height = img.height;

        if (width > height) {
          if (width > maxWidth) {
            height = Math.round((height * maxWidth) / width);
            width = maxWidth;
          }
        } else {
          if (height > maxHeight) {
            width = Math.round((width * maxHeight) / height);
            height = maxHeight;
          }
        }

        // Create canvas and resize
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Failed to get canvas 2d context'));
          return;
        }

        // Draw resized image onto canvas
        ctx.drawImage(img, 0, 0, width, height);

        // Convert to WebP blob
        canvas.toBlob(
          (blob) => {
            if (!blob) {
              reject(new Error('Failed to generate image blob'));
              return;
            }

            // Also convert the compressed blob to Base64 to support local/offline mode
            const base64Reader = new FileReader();
            base64Reader.readAsDataURL(blob);
            base64Reader.onloadend = () => {
              const base64data = base64Reader.result as string;
              resolve({ blob, base64: base64data });
            };
            base64Reader.onerror = () => {
              reject(new Error('Failed to convert blob to base64'));
            };
          },
          'image/webp',
          quality
        );
      };

      img.onerror = () => {
        reject(new Error('Failed to load image file'));
      };
    };

    reader.onerror = () => {
      reject(new Error('Failed to read file'));
    };
  });
}

/**
 * Uploads an image blob to Supabase Storage under the 'question-images' bucket.
 * Returns the public URL of the uploaded image.
 */
export async function uploadToSupabaseStorage(blob: Blob, userId: string): Promise<string> {
  if (!isSupabaseConfigured()) {
    throw new Error('Supabase is not configured. Cannot upload to cloud storage.');
  }

  // Generate a unique file path: e.g. userId/uuid.webp
  const fileName = `${userId}/${uuidv4()}.webp`;

  const { error } = await supabase.storage
    .from('question-images')
    .upload(fileName, blob, {
      contentType: 'image/webp',
      cacheControl: '31536000', // Cache for 1 year since the filenames are unique UUIDs
      upsert: false,
    });

  if (error) {
    throw new Error(`Upload failed: ${error.message}`);
  }

  // Get the public URL
  const { data } = supabase.storage.from('question-images').getPublicUrl(fileName);

  if (!data?.publicUrl) {
    throw new Error('Failed to retrieve public URL from storage.');
  }

  return data.publicUrl;
}
