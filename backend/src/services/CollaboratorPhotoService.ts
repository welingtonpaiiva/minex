import crypto from 'crypto';
import sharp from 'sharp';
import { withTransaction, lockRow } from '../config/db';
import { id, audit } from './OperationalService';

export async function saveCollaboratorPhoto(collaboratorId: number, image: unknown, userId: number) {
  const ref = id(collaboratorId); id(userId);
  if (typeof image !== 'string' || !/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(image)) throw new Error('Selecione uma fotografia JPEG');
  let buffer = Buffer.from(image.split(',')[1], 'base64');
  if (buffer.length < 20 || buffer.length > 512 * 1024 || buffer.readUInt16BE(0) !== 0xffd8 || buffer.readUInt16BE(buffer.length - 2) !== 0xffd9) throw new Error('Fotografia inválida ou acima de 512 KB');
  const processed = await sharp(buffer, { limitInputPixels: 25000000 }).rotate().resize({ width: 640, height: 640, fit: 'inside', withoutEnlargement: true }).jpeg({ quality: 82 }).toBuffer({ resolveWithObject: true });
  buffer = processed.data;
  const hash = crypto.createHash('sha256').update(buffer).digest('hex');
  // Reuses the caller's transaction when saving metadata and a photo together.
  // The lock also serializes repeated submissions for the same collaborator.
  return withTransaction(async execute => {
    if (!(await execute('SELECT id FROM colaboradores WHERE id = ?' + lockRow, [ref])).length) throw new Error('Colaborador não encontrado');
    let photo = (await execute('SELECT id, colaborador_id, arquivo FROM fotos WHERE sha256 = ?' + lockRow, [hash]))[0];
    if (photo && Number(photo.colaborador_id) !== ref) throw new Error('Esta fotografia já pertence a outro colaborador. Confira a identificação.');
    if (!photo) {
      const filename = crypto.randomUUID() + '.jpg';
      const inserted = await execute('INSERT INTO fotos (colaborador_id, arquivo, sha256, tamanho, largura, altura, responsavel_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
        [ref, filename, hash, buffer.length, processed.info.width, processed.info.height, userId, new Date().toISOString()]);
      photo = { id: inserted[0].id, colaborador_id: ref, arquivo: filename };
    }
    if (!(await execute('SELECT id FROM foto_conteudos WHERE foto_id = ?', [photo.id])).length) {
      await execute('INSERT INTO foto_conteudos (foto_id, imagem_base64) VALUES (?, ?)', [photo.id, buffer.toString('base64')]);
    }
    const url = '/api/fotos/' + photo.arquivo;
    await execute('UPDATE colaboradores SET foto_url = ?, updated_at = ? WHERE id = ?', [url, new Date().toISOString(), ref]);
    await audit(userId, 'FOTOGRAFIA', 'colaborador', ref, { foto_url: url }, execute);
    return { foto_url: url };
  });
}
