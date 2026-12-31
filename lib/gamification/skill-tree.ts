export interface SkillTreeLoot {
  lootId: string
  title: string
  description: string | null
  fileType: string
  unlocked: boolean
}

export interface SkillTreeModule {
  moduleId: string
  title: string
  orderIndex: number
  unlocked: boolean
  completed: boolean
  loot: SkillTreeLoot[]
}

export interface SkillTreeCourse {
  courseId: string
  slug: string
  title: string
  difficulty: string | null
  prerequisiteCourseId: string | null
  hasAccess: boolean
  prerequisiteLocked: boolean
  completed: boolean
  modules: SkillTreeModule[]
}

export interface SkillTreeNode extends SkillTreeCourse {
  children: SkillTreeNode[]
}

/** One course can open several others, so the prerequisite links form branches. */
export function buildSkillTree(courses: SkillTreeCourse[]): SkillTreeNode[] {
  const nodes = new Map(courses.map((c) => [c.courseId, { ...c, children: [] as SkillTreeNode[] }]))
  const roots: SkillTreeNode[] = []

  const isInCycle = (startId: string): boolean => {
    const seen = new Set<string>()
    let current = nodes.get(startId)?.prerequisiteCourseId ?? null
    while (current && nodes.has(current) && !seen.has(current)) {
      if (current === startId) return true
      seen.add(current)
      current = nodes.get(current)!.prerequisiteCourseId
    }
    return false
  }

  for (const node of nodes.values()) {
    const parent = node.prerequisiteCourseId ? nodes.get(node.prerequisiteCourseId) : undefined
    if (parent && !isInCycle(node.courseId)) parent.children.push(node)
    else roots.push(node)
  }
  return roots
}
