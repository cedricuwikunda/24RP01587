const STOP_WORDS = new Set([
  'the', 'and', 'for', 'with', 'that', 'this', 'from', 'into', 'your', 'have',
  'will', 'are', 'was', 'were', 'been', 'being', 'using', 'used', 'based',
  'system', 'project', 'application', 'platform', 'portal', 'web', 'mobile',
  'students', 'student', 'musanze', 'rwanda', 'district', 'local', 'help',
  'make', 'provide', 'lack', 'through', 'their', 'they', 'them', 'can', 'not',
  'but', 'all', 'also', 'which', 'where', 'when', 'who', 'how', 'more', 'than'
]);

function tokenize(text) {
  if (!text) return [];
  return String(text)
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((word) => word.length >= 3 && !STOP_WORDS.has(word));
}

function buildTokenSet(project) {
  const combined = [
    project.ProjectName,
    project.ProjectName, // weight title higher via inclusion, plus separate title overlap
    project.ProjectProblems,
    project.ProjectSolutions,
    project.ProjectAbstract
  ]
    .filter(Boolean)
    .join(' ');
  return new Set(tokenize(combined));
}

/**
 * Compare a candidate proposal against existing projects to detect cloning/redundancy.
 */
function findSimilarProjects(candidate, existingProjects) {
  const candidateTitleTokens = new Set(tokenize(candidate.ProjectName));
  const candidateAllTokens = buildTokenSet(candidate);

  if (candidateAllTokens.size === 0) {
    return [];
  }

  const matches = [];

  for (const existing of existingProjects) {
    if (candidate.excludeCode && existing.ProjectCode === candidate.excludeCode) {
      continue;
    }

    const existingTitleTokens = new Set(tokenize(existing.ProjectName));
    const existingAllTokens = buildTokenSet(existing);

    const sharedAll = [];
    for (const token of candidateAllTokens) {
      if (existingAllTokens.has(token)) {
        sharedAll.push(token);
      }
    }

    const sharedTitle = [];
    for (const token of candidateTitleTokens) {
      if (existingTitleTokens.has(token)) {
        sharedTitle.push(token);
      }
    }

    const unionSize = new Set([...candidateAllTokens, ...existingAllTokens]).size;
    const jaccardScore = unionSize > 0 ? sharedAll.length / unionSize : 0;

    const titleUnion = new Set([...candidateTitleTokens, ...existingTitleTokens]).size;
    const titleScore = titleUnion > 0 ? sharedTitle.length / titleUnion : 0;

    // Weighted similarity percentage (0-100)
    const score = Math.round((jaccardScore * 0.65 + titleScore * 0.35) * 100);

    if (score >= 18 || sharedTitle.length >= 2 || sharedAll.length >= 4) {
      matches.push({
        ProjectCode: existing.ProjectCode,
        ProjectName: existing.ProjectName,
        ProjectStatus: existing.ProjectStatus,
        OptionCode: existing.OptionCode,
        StudentRegNumber: existing.StudentRegNumber,
        similarityPercent: Math.min(score, 100),
        matchedKeywords: sharedAll.slice(0, 10)
      });
    }
  }

  return matches.sort((a, b) => b.similarityPercent - a.similarityPercent).slice(0, 5);
}

module.exports = {
  findSimilarProjects
};
