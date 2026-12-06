const DEFAULT_BOUNDARIES = [
  { minPct: 90, maxPct: 100, grade: 'A+', gradePoint: 10 },
  { minPct: 80, maxPct: 89.99, grade: 'A', gradePoint: 9 },
  { minPct: 70, maxPct: 79.99, grade: 'B+', gradePoint: 8 },
  { minPct: 60, maxPct: 69.99, grade: 'B', gradePoint: 7 },
  { minPct: 50, maxPct: 59.99, grade: 'C', gradePoint: 6 },
  { minPct: 40, maxPct: 49.99, grade: 'D', gradePoint: 5 },
  { minPct: 0, maxPct: 39.99, grade: 'F', gradePoint: 0 },
];

function computeGrade(percentage, boundaries = DEFAULT_BOUNDARIES) {
  const pct = Number(percentage || 0);
  const list = Array.isArray(boundaries) && boundaries.length > 0 ? boundaries : DEFAULT_BOUNDARIES;
  for (const b of list) {
    if (pct >= Number(b.minPct) && pct <= Number(b.maxPct)) {
      return b.grade;
    }
  }
  return pct >= 40 ? 'D' : 'F';
}

function assignRanks(items, policy = 'COMPETITION') {
  if (policy === 'NONE') {
    return items.map((it) => ({ ...it, classRank: null }));
  }

  const sorted = [...items].sort((a, b) => Number(b.percentage) - Number(a.percentage));
  let currentRank = 0;
  let denseRank = 0;
  let prevPct = null;

  return sorted.map((item, idx) => {
    const pct = Number(item.percentage);
    if (prevPct === null || pct < prevPct) {
      currentRank = idx + 1;
      denseRank += 1;
    }
    prevPct = pct;
    return {
      ...item,
      classRank: policy === 'DENSE' ? denseRank : currentRank,
    };
  });
}

async function calculateExamResults(client, schoolId, examId) {
  const examRes = await client.query(
    `SELECT e.*, gs.boundaries
     FROM examinations e
     LEFT JOIN grading_schemes gs ON gs.id = e.grading_scheme_id
     WHERE e.id = $1 AND e.school_id = $2`,
    [examId, schoolId]
  );
  if (examRes.rows.length === 0) {
    throw Object.assign(new Error('Examination not found'), { status: 404 });
  }
  const exam = examRes.rows[0];
  const boundaries = exam.boundaries || DEFAULT_BOUNDARIES;

  const marksRes = await client.query(
    `SELECT * FROM examination_marks WHERE school_id = $1 AND examination_id = $2`,
    [schoolId, examId]
  );

  const byStudent = new Map();
  for (const m of marksRes.rows) {
    if (!byStudent.has(m.student_id)) {
      byStudent.set(m.student_id, {
        studentId: m.student_id,
        classId: m.class_id,
        totalObtained: 0,
        totalMax: 0,
        anyFailed: false,
        allAbsent: true,
      });
    }
    const acc = byStudent.get(m.student_id);
    if (m.result_status === 'EXEMPTED') continue;
    if (m.result_status !== 'ABSENT') acc.allAbsent = false;

    const obt = m.result_status === 'ABSENT' ? 0 : Number(m.marks_obtained || 0);
    const max = Number(m.max_marks || 100);
    const pass = Number(m.passing_marks || 33);

    acc.totalObtained += obt;
    acc.totalMax += max;
    if (m.result_status === 'ABSENT' || obt < pass) {
      acc.anyFailed = true;
    }
  }

  const rawResults = [];
  for (const acc of byStudent.values()) {
    const pct = acc.totalMax > 0 ? Math.round((acc.totalObtained / acc.totalMax) * 10000) / 100 : 0;
    const grade = computeGrade(pct, boundaries);
    const resultStatus = acc.allAbsent ? 'ABSENT' : acc.anyFailed ? 'FAIL' : 'PASS';
    rawResults.push({
      ...acc,
      percentage: pct,
      overallGrade: grade,
      resultStatus,
    });
  }

  const ranked = assignRanks(rawResults, exam.ranking_policy || 'COMPETITION');
  for (const r of ranked) {
    await client.query(
      `INSERT INTO student_overall_results (
         school_id, examination_id, student_id, class_id, total_obtained, total_max,
         percentage, overall_grade, result_status, class_rank, calculated_at
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,NOW())
       ON CONFLICT (examination_id, student_id) DO UPDATE SET
         total_obtained = EXCLUDED.total_obtained,
         total_max = EXCLUDED.total_max,
         percentage = EXCLUDED.percentage,
         overall_grade = EXCLUDED.overall_grade,
         result_status = EXCLUDED.result_status,
         class_rank = EXCLUDED.class_rank,
         version_number = student_overall_results.version_number + 1,
         calculated_at = NOW()`,
      [
        schoolId,
        examId,
        r.studentId,
        r.classId,
        r.totalObtained,
        r.totalMax,
        r.percentage,
        r.overallGrade,
        r.resultStatus,
        r.classRank,
      ]
    );
  }

  return { calculatedCount: ranked.length, results: ranked };
}

module.exports = {
  DEFAULT_BOUNDARIES,
  computeGrade,
  assignRanks,
  calculateExamResults,
};
