/** Contrato mínimo del archivo subido; evita depender de tipos globales de multer. */
export interface UploadedFile {
  originalname: string;
  mimetype: string;
  size: number;
  buffer: Buffer;
}
