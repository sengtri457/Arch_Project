export const queryKeys = {
  account: {
    devices: (userId: string) => ["account", "devices", userId] as const,
  },
  courses: {
    all: ["courses"] as const,
    list: (category?: string) => ["courses", "list", category] as const,
    detail: (slug: string) => ["courses", "detail", slug] as const,
    lessons: (courseId: string) => ["courses", "lessons", courseId] as const,
  },
  projects: {
    all: ["projects"] as const,
    featured: (limit?: number) => ["projects", "featured", limit] as const,
    detail: (slug: string) => ["projects", "detail", slug] as const,
  },
  testimonials: {
    all: ["testimonials"] as const,
  },
  access: {
    check: (userId: string, courseId: string) => ["access", userId, courseId] as const,
    map: (userId: string) => ["access", "map", userId] as const,
  },
  dashboard: {
    enrolled: (userId: string) => ["dashboard", "enrolled", userId] as const,
    progress: (userId: string, courseId: string) => ["dashboard", "progress", userId, courseId] as const,
    stats: (userId: string) => ["dashboard", "stats", userId] as const,
    certificates: (userId: string) => ["dashboard", "certificates", userId] as const,
    subscription: (userId: string) => ["dashboard", "subscription", userId] as const,
    groups: (userId: string) => ["dashboard", "groups", userId] as const,
    labProgress: (userId: string, courseId: string) => ["dashboard", "labs", userId, courseId] as const,
  },
  classroom: {
    course: (slug: string) => ["classroom", "course", slug] as const,
    lessons: (courseId: string) => ["classroom", "lessons", courseId] as const,
    progress: (userId: string, courseId: string) => ["classroom", "progress", userId, courseId] as const,
    certificate: (userId: string, courseId: string) => ["classroom", "cert", userId, courseId] as const,
    video: (lessonId: string) => ["classroom", "video", lessonId] as const,
    exercise: (lessonId: string) => ["classroom", "exercise", lessonId] as const,
    submission: (userId: string, lessonId: string) => ["classroom", "submission", userId, lessonId] as const,
    comments: (lessonId: string) => ["classroom", "comments", lessonId] as const,
  },
  admin: {
    profiles: ["admin", "profiles"] as const,
    courses: ["admin", "courses"] as const,
    projects: ["admin", "projects"] as const,
    projectsCount: ["admin", "projects", "count"] as const,
    projectsPage: (params: {
      page: number;
      pageSize: number;
      search: string;
      category: string;
      source: string;
    }) => ["admin", "projects", "page", params] as const,
    messages: ["admin", "messages"] as const,
    submissions: ["admin", "submissions"] as const,
    enrollments: ["admin", "enrollments"] as const,
    progressLogs: ["admin", "progressLogs"] as const,
    adminLessons: ["admin", "lessons"] as const,
    certificates: ["admin", "certificates"] as const,
    plans: ["admin", "plans"] as const,
    promos: ["admin", "promos"] as const,
    pendingEnrollments: ["admin", "pendingEnrollments"] as const,
    studentWork: ["admin", "studentWork"] as const,
    youtubeVideos: ["admin", "youtubeVideos"] as const,
    payments: ["admin", "payments"] as const,
  },
  studentWork: {
    all: ["studentWork"] as const,
    list: (filters?: { field?: string; search?: string }) => ["studentWork", "list", filters] as const,
    detail: (slug: string) => ["studentWork", "detail", slug] as const,
    ratings: (postId: string) => ["studentWork", "ratings", postId] as const,
    userRating: (postId: string, userId: string) => ["studentWork", "userRating", postId, userId] as const,
  },
  youtubeVideos: {
    all: ["youtubeVideos"] as const,
    list: (filters?: { category?: string; search?: string }) => ["youtubeVideos", "list", filters] as const,
  },
  play: {
    arcade: (userId: string, software: string) => ["play", "arcade", userId, software] as const,
    jams: ["play", "jams"] as const,
    currentJams: ["play", "currentJams"] as const,
    jam: (jamId: string, userId: string) => ["play", "jam", jamId, userId] as const,
    badges: (userId: string) => ["play", "badges", userId] as const,
    portfolio: (userId: string) => ["play", "portfolio", userId] as const,
    skillTree: (userId: string, courseId?: string) => ["play", "skillTree", userId, courseId ?? "all"] as const,
  },
  gamification: {
    playAccess: (userId: string) => ["gamification", "playAccess", userId] as const,
    summary: (userId: string) => ["gamification", "summary", userId] as const,
    progression: (userId: string, courseId: string) => ["gamification", "progression", userId, courseId] as const,
    quiz: (userId: string, moduleId: string) => ["gamification", "quiz", userId, moduleId] as const,
  },
}