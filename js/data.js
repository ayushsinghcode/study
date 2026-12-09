import { supabase } from './supabase-client.js';

export async function fetchStudyData(userId) {
  const [subjectsRes, modulesRes, lecturesRes, progressRes, announcementsRes] = await Promise.all([
    supabase.from('subjects').select('*').order('order', { ascending: true }).order('created_at', { ascending: true }),
    supabase.from('modules').select('*').order('order', { ascending: true }).order('created_at', { ascending: true }),
    supabase.from('lectures').select('*').order('order', { ascending: true }).order('created_at', { ascending: true }),
    supabase.from('lecture_progress').select('lecture_id, watched, updated_at').eq('user_id', userId),
    supabase.from('announcements').select('*').order('pinned', { ascending: false }).order('created_at', { ascending: false })
  ]);

  const err = subjectsRes.error || modulesRes.error || lecturesRes.error || progressRes.error || announcementsRes.error;
  if (err) throw new Error(err.message);

  const progressRows = progressRes.data || [];
  const watchedSet = new Set(progressRows.filter((p) => p.watched).map((p) => p.lecture_id));

  return {
    subjects: subjectsRes.data || [],
    modules: modulesRes.data || [],
    lectures: lecturesRes.data || [],
    progressRows,
    watchedSet,
    announcements: announcementsRes.data || []
  };
}

export function computeModuleProgress(moduleId, lectures, watchedSet) {
  const modLectures = lectures.filter((l) => l.module_id === moduleId);
  const total = modLectures.length;
  const watched = modLectures.filter((l) => watchedSet.has(l.id)).length;
  const pct = total === 0 ? 0 : Math.round((watched / total) * 100);
  return { total, watched, pct };
}

export function computeSubjectProgress(subjectId, modules, lectures, watchedSet) {
  const modIds = new Set(modules.filter((m) => m.subject_id === subjectId).map((m) => m.id));
  const subLectures = lectures.filter((l) => modIds.has(l.module_id));
  const total = subLectures.length;
  const watched = subLectures.filter((l) => watchedSet.has(l.id)).length;
  const pct = total === 0 ? 0 : Math.round((watched / total) * 100);
  return { total, watched, pct, moduleCount: modIds.size };
}

/**
 * Returns flat ordered list of lectures for a subject (module.order, then lecture.order).
 */
export function getOrderedSubjectLectures(subjectId, modules, lectures) {
  const subModules = modules.filter((m) => m.subject_id === subjectId);
  const result = [];
  for (const mod of subModules) {
    const modLectures = lectures.filter((l) => l.module_id === mod.id);
    for (const lec of modLectures) {
      result.push({ ...lec, moduleTitle: mod.title });
    }
  }
  return result;
}

export async function setLectureWatched(userId, lectureId, watched) {
  const { error } = await supabase
    .from('lecture_progress')
    .upsert(
      {
        user_id: userId,
        lecture_id: lectureId,
        watched,
        updated_at: new Date().toISOString()
      },
      { onConflict: 'user_id,lecture_id' }
    );
  if (error) throw new Error(error.message);
}
