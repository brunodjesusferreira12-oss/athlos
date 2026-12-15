const marker='[Diário ATHLOS]';

export function recoveryNote(pain,extras) {
  const values=Object.entries(extras).filter(([,value])=>value.trim())
    .map(([key,value])=>key+': '+value.trim());
  if(!values.length) return pain.trim();
  return [pain.trim(),marker,...values].filter(Boolean).join('\n');
}

export function painFromDiary(note) {
  return note?.split(marker,1)[0].trim()??'';
}

export function readableDiaryNote(note) {
  return note.replace(marker+'\n','').trim();
}
