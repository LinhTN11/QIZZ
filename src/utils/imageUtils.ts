/**
 * Compresses an image file to WebP format with a maximum width/height.
 * Returns both Blob and compact base64 Data URL so images work offline and sync via Firestore.
 */
export function compressToWebP(
  file: File,
  maxWidth = 800,
  maxHeight = 800,
  quality = 0.65,
): Promise<{ blob: Blob; base64: string }> {
  return new Promise((resolve, reject) => {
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
        let width = img.width;
        let height = img.height;

        if (width > height) {
          if (width > maxWidth) {
            height = Math.round((height * maxWidth) / width);
            width = maxWidth;
          }
        } else if (height > maxHeight) {
          width = Math.round((width * maxHeight) / height);
          height = maxHeight;
        }

        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Failed to get canvas 2d context'));
          return;
        }

        ctx.drawImage(img, 0, 0, width, height);

        canvas.toBlob(
          (blob) => {
            if (!blob) {
              reject(new Error('Failed to generate image blob'));
              return;
            }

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
          quality,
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
