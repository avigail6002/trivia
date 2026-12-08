// סוג ומידות של תמונה לפי התוכן (לא לפי מה שהדפדפן הצהיר): PNG, JPEG, GIF.
// מחזיר { ext, mime, width, height } או null אם זו לא תמונה תקינה מהסוגים האלה
function imageInfo(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 24) return null;
  // PNG: חתימה + IHDR (רוחב וגובה בבייטים 16–23)
  if (buf.readUInt32BE(0) === 0x89504e47 && buf.toString('latin1', 12, 16) === 'IHDR') {
    return { ext: '.png', mime: 'image/png', width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
  }
  // GIF: GIF87a / GIF89a, רוחב וגובה (little endian) בבייטים 6–9
  if (buf.toString('latin1', 0, 4) === 'GIF8') {
    return { ext: '.gif', mime: 'image/gif', width: buf.readUInt16LE(6), height: buf.readUInt16LE(8) };
  }
  // JPEG: מחפשים את מקטע ה-SOF (מכיל את המידות)
  if (buf[0] === 0xff && buf[1] === 0xd8) {
    let i = 2;
    while (i + 9 < buf.length) {
      if (buf[i] !== 0xff) { i += 1; continue; }
      const marker = buf[i + 1];
      if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) { i += 2; continue; }
      const len = buf.readUInt16BE(i + 2);
      const isSof = marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker);
      if (isSof) return { ext: '.jpg', mime: 'image/jpeg', width: buf.readUInt16BE(i + 7), height: buf.readUInt16BE(i + 5) };
      i += 2 + len;
    }
  }
  return null;
}

module.exports = { imageInfo };
