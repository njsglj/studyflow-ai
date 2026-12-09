export async function readAdminOverview(db, userId) {
  async function count(table, filter) {
    let query = db.from(table).select('id', { count: 'exact', head: true });
    if (filter) query = query.eq(...filter);
    const { count, error } = await query;
    return error ? null : count;
  }

  const [users, courses, questions, student, teacher, admin] = await Promise.all([
    count('profiles'),
    count('courses'),
    count('qa_history', ['user_id', userId]),
    count('profiles', ['role', 'student']),
    count('profiles', ['role', 'teacher']),
    count('profiles', ['role', 'admin'])
  ]);
  return { users, courses, questions, roles: { student, teacher, admin }, dataSource: 'supabase' };
}
