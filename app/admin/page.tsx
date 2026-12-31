"use client"

import { useState, useEffect, useCallback } from "react"
import { useAuth } from "@/components/auth-provider"
import { Navigation } from "@/components/navigation"
import { Footer } from "@/components/footer"
import { createClient } from "@/lib/supabase/client"
import { Profile } from "@/components/auth-provider"
import { Course, getLessonCoverImage } from "@/lib/courses-data"
import { Project } from "@/lib/projects-data"
import { getMediaUrl } from "@/lib/utils"
import Swal from "sweetalert2"
import { useAdminData, useAdminProjectsPage } from "@/lib/react-query/hooks/use-admin"
import { useAddYoutubeVideoMutation, useUpdateYoutubeVideoMutation, useDeleteYoutubeVideoMutation } from "@/lib/react-query/hooks/use-youtube-videos"
import { YoutubeVideo } from "@/types/youtube-video"
import { exportCourseToExcel, exportCourseToPDF } from "@/lib/export-utils"
import { SyllabusDragList } from "@/components/admin/syllabus-drag-list"
import { TrafficPanel } from "@/components/admin/traffic-panel"
import { LootPanel } from "@/components/admin/loot-panel"
import { JamsPanel } from "@/components/admin/jams-panel"
import { buildInquiryMailto, buildGmailWebUrl } from "@/lib/inquiry-utils"
import {
  MAX_BEHANCE_IMPORT_URLS,
  extractBehanceId,
  normalizeBehanceUrl,
} from "@/lib/behance"
import {
  ADMIN_PROJECT_CATEGORIES,
  ADMIN_PROJECTS_PAGE_SIZES,
  DEFAULT_ADMIN_PROJECTS_PAGE_SIZE,
  calculateTotalPages,
  clampPage,
  getVisiblePageNumbers,
  type AdminProjectSourceFilter,
} from "@/lib/admin-projects"

const MySwal = Swal.mixin({
  background: '#060010',
  color: '#fff',
  confirmButtonColor: '#9ACD32',
  cancelButtonColor: '#27272a',
  customClass: {
    popup: 'border border-zinc-800 rounded-2xl shadow-2xl font-sans text-white bg-zinc-950',
    title: 'text-white font-bold',
    htmlContainer: 'text-zinc-300',
    confirmButton: 'px-5 py-2.5 rounded-xl font-semibold text-black hover:opacity-90 transition-opacity',
    cancelButton: 'px-5 py-2.5 rounded-xl font-semibold hover:bg-zinc-800 transition-colors'
  },
  buttonsStyling: true
})

type AdminCourseRow = Course & {
  thumbnail_url?: string | null
  difficulty?: string | null
  software_used?: string | null
  slug?: string | null
  instructor?: string | null
  category?: string | null
  required_plan_id?: number | null
  is_published?: boolean | null
}

type AdminProjectRow = Project & {
  cover_image_url?: string | null
  slug?: string | null
  software_used?: string | null
  software?: string | null
  is_featured?: boolean | null
  client?: string | null
  scope?: string | null
  features_json?: string[] | null
  challenges_json?: string[] | null
  solutions_json?: string[] | null
  behance_id?: string | null
  behance_url?: string | null
}

type AdminProfileRow = Profile & {
  email?: string | null
}
import { Button } from "@/components/ui/button"
import { useRouter } from "next/navigation"
import Link from "next/link"
import { 
  Users, 
  BookOpen, 
  Layers,
  FolderGit, 
  ShieldAlert, 
  Settings, 
  UserPlus, 
  Plus, 
  Trash2, 
  Edit3, 
  Loader2, 
  TrendingUp, 
  FileText,
  Lock,
  Globe,
  Award,
  Tag,
  Gift,
  Trophy,
  Quote,
  BarChart3,
  ChevronLeft,
  ChevronRight,
  LogOut,
  Check,
  Star,
  Sparkles,
  Play,
  CreditCard,
  DollarSign,
  Upload,
  Send,
  RefreshCw,
  AlertTriangle,
  Mail,
  Copy,
  ExternalLink,
  Search,
  X
} from "lucide-react"
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Legend,
  AreaChart,
  Area,
  PieChart,
  Pie,
  Cell
} from "recharts"

type AdminTab = "overview" | "crm" | "courses" | "modules" | "projects" | "submissions" | "inquiries" | "analytics" | "plans" | "promos" | "testimonials" | "users" | "manual_access" | "student-showcase" | "media" | "payments" | "traffic" | "loot" | "jams"

function generateLessonAssetFileName(originalName: string): string {
  const sanitizedName = originalName.replace(/[^a-zA-Z0-9.-]/g, '_')
  return `${Date.now()}-${sanitizedName}`
}

function generateProjectImageFileName(originalName: string): string {
  const fileExt = originalName.split('.').pop()
  return `${Date.now()}-${Math.random().toString(36).substring(2, 9)}.${fileExt}`
}

function generateModuleCoverFileName(originalName: string): string {
  const fileExt = originalName.split('.').pop() || 'jpg'
  const id = typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}`
  return `${id}.${fileExt}`
}

function generateLessonThumbnailFileName(originalName: string): string {
  const fileExt = originalName.split('.').pop() || 'jpg'
  const id = typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}`
  return `lesson-thumb-${id}.${fileExt}`
}

export default function AdminDashboard() {
  const { user, profile, loading, signOut } = useAuth()
  const [activeTab, setActiveTab] = useState<AdminTab>("overview")

  const adminData = useAdminData(activeTab)
  const profiles = adminData.profiles as AdminProfileRow[]
  const courses = adminData.courses as AdminCourseRow[]
  const projectsCount = adminData.projectsCount
  const messages = adminData.messages as any[]
  const submissions = adminData.submissions as any[]
  const enrollments = adminData.enrollments as any[]
  const progressLogs = adminData.progressLogs as any[]
  const lessons = adminData.lessons as any[]
  const certificates = adminData.certificates as any[]
  const plans = adminData.plans as any[]
  const promos = adminData.promos as any[]
  const testimonials = adminData.testimonials as any[]
  const pendingEnrollments = adminData.pendingEnrollments as any[]
  const studentWork = (adminData as any).studentWork as any[]
  const youtubeVideos = (adminData as any).youtubeVideos as YoutubeVideo[]
  const payments = (adminData as any).payments as any[]
  const loadingData = adminData.isLoading
  const invalidateAll = adminData.invalidateAll

  useEffect(() => {
    const tabParam = new URLSearchParams(window.location.search).get("tab")
    const validTabs: AdminTab[] = ["overview", "analytics", "courses", "modules", "projects", "submissions", "crm", "plans", "promos", "testimonials", "inquiries", "users", "manual_access", "student-showcase", "media", "payments", "traffic", "loot", "jams"]
    if (tabParam && validTabs.includes(tabParam as AdminTab)) {
      setActiveTab(tabParam as AdminTab)
    }
  }, [])
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(false)
  const [submissionFilter, setSubmissionFilter] = useState<"pending" | "graded" | "all">("pending")
  const [submissionSearch, setSubmissionSearch] = useState("")
  const [selectedStudent, setSelectedStudent] = useState<Profile | null>(null)
  
  // Plans & Pricing CRUD states
  const [selectedPlan, setSelectedPlan] = useState<any | null>(null)
  const [editPlanName, setEditPlanName] = useState<string>("")
  const [editPlanCode, setEditPlanCode] = useState<string>("")
  const [editPlanPrice, setEditPlanPrice] = useState<string>("")
  const [editPlanInterval, setEditPlanInterval] = useState<string>("monthly")
  const [editPlanActive, setEditPlanActive] = useState<boolean>(true)
  const [isSavingPlan, setIsSavingPlan] = useState<boolean>(false)
  const [showPlanModal, setShowPlanModal] = useState<boolean>(false)
  const [planForm, setPlanForm] = useState({
    name: "",
    code: "",
    price: "19.99",
    interval: "monthly",
    is_active: true
  })

  // Promo Codes CRUD States
  const [showPromoModal, setShowPromoModal] = useState<boolean>(false)
  const [promoForm, setPromoForm] = useState({
    code: "",
    type: "percentage",
    value: "10.00",
    max: "",
    expiry: "",
    is_active: true
  })

  // Testimonials CRUD States
  const [showTestimonialModal, setShowTestimonialModal] = useState<boolean>(false)
  const [editingTestimonialId, setEditingTestimonialId] = useState<string | null>(null)
  const [testimonialForm, setTestimonialForm] = useState({
    name: "",
    role: "",
    organization: "",
    text: ""
  })

  // Client Inquiries state
  const [copiedEmailId, setCopiedEmailId] = useState<string | null>(null)
  const handleCopyEmail = (msgId: string, email: string) => {
    if (!email) return
    navigator.clipboard.writeText(email).then(() => {
      setCopiedEmailId(msgId)
      setTimeout(() => {
        setCopiedEmailId((prev) => (prev === msgId ? null : prev))
      }, 2000)
    }).catch((err) => {
      console.error("Failed to copy email:", err)
    })
  }
  
  // Courses CRUD states are now handled on separate routes (/admin/courses/new and /admin/courses/[courseId]/edit)

  // Syllabus Lessons CRUD States
  const [showSyllabusModal, setShowSyllabusModal] = useState(false)
  const [activeSyllabusCourse, setActiveSyllabusCourse] = useState<any | null>(null)
  const [showLessonModal, setShowLessonModal] = useState(false)
  const [editingLesson, setEditingLesson] = useState<any | null>(null)
  const [lessonForm, setLessonForm] = useState({
    title: "",
    video_url: "",
    duration: "600",
    index: "1",
    source: "direct",
    downloadable_asset_url: "",
    download_description: "",
    thumbnail_url: ""
  })
  const [resourceItems, setResourceItems] = useState<Array<{ url: string; desc: string }>>([
    { url: "", desc: "" }
  ])

  const parseMultipleResources = (raw?: string | null): Array<{ url: string; desc: string }> => {
    if (!raw || !raw.trim()) return [{ url: "", desc: "" }]
    const lines = raw.split(/\n|;;/).map(l => l.trim()).filter(Boolean)
    const items = lines.map(line => {
      const parts = line.split('|')
      return { url: parts[0].trim(), desc: parts.slice(1).join('|').trim() }
    })
    return items.length > 0 ? items : [{ url: "", desc: "" }]
  }

  const serializeResourceItems = (items: Array<{ url: string; desc: string }>): string => {
    return items
      .filter(item => item.url.trim().length > 0)
      .map(item => item.desc.trim() ? `${item.url.trim()}|${item.desc.trim()}` : item.url.trim())
      .join('\n')
  }

  // Module CRUD States
  const [showModuleModal, setShowModuleModal] = useState(false)
  const [editingModuleId, setEditingModuleId] = useState<string | null>(null)
  const [savingModule, setSavingModule] = useState(false)
  const [moduleForm, setModuleForm] = useState({
    title: "",
    description: "",
    cover_image_url: "",
    order_index: 1,
    is_published: true,
    selectedLessonIds: [] as string[]
  })
  const [uploadingModuleCover, setUploadingModuleCover] = useState(false)

  const handleModuleCoverUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return

    setUploadingModuleCover(true)
    try {
      const fileName = generateModuleCoverFileName(file.name)
      const filePath = `module-covers/${fileName}`

      const { error: uploadError } = await supabase.storage
        .from('projects')
        .upload(filePath, file, {
          contentType: file.type,
          cacheControl: '31536000',
          upsert: true
        })

      if (uploadError) throw uploadError

      const { data } = supabase.storage
        .from('projects')
        .getPublicUrl(filePath)

      setModuleForm(prev => ({ ...prev, cover_image_url: data.publicUrl }))
    } catch (err: any) {
      MySwal.fire({ icon: 'error', title: 'Upload Failed', text: `Upload failed: ${err.message}` })
    } finally {
      setUploadingModuleCover(false)
    }
  }

  // Assign Lessons Modal State
  const [targetAssignModule, setTargetAssignModule] = useState<any | null>(null)
  const [assignLessonIds, setAssignLessonIds] = useState<string[]>([])
  const [savingAssign, setSavingAssign] = useState(false)

  const handleOpenCreateModule = () => {
    setEditingModuleId(null)
    setModuleForm({
      title: "",
      description: "",
      cover_image_url: "",
      order_index: modulesTabModules.length + 1,
      is_published: true,
      selectedLessonIds: []
    })
    setShowModuleModal(true)
  }

  const handleOpenEditModule = (mod: any) => {
    setEditingModuleId(mod.module_id)
    const currentLessonIds = (mod.lessons || []).map((l: any) => l.lesson_id)
    setModuleForm({
      title: mod.title || "",
      description: mod.description || "",
      cover_image_url: mod.cover_image_url || mod.cover_image || "",
      order_index: mod.order_index || 1,
      is_published: mod.is_published !== false,
      selectedLessonIds: currentLessonIds
    })
    setShowModuleModal(true)
  }

  const handleSaveModule = async (e?: React.FormEvent) => {
    if (e) e.preventDefault()
    if (!moduleForm.title || !selectedModuleCourseId) return
    setSavingModule(true)
    try {
      const url = "/api/admin/modules"
      const method = editingModuleId ? "PUT" : "POST"
      const payload = {
        ...moduleForm,
        course_id: selectedModuleCourseId,
        selected_lesson_ids: moduleForm.selectedLessonIds,
        ...(editingModuleId ? { module_id: editingModuleId } : {})
      }

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      })

      if (res.ok) {
        setShowModuleModal(false)
        loadModulesForSelectedCourse(selectedModuleCourseId)
        MySwal.fire({
          icon: "success",
          title: editingModuleId ? "Module Updated" : "Module Created",
          toast: true,
          position: "top-end",
          showConfirmButton: false,
          timer: 2000
        })
      } else {
        const data = await res.json().catch(() => ({}))
        alert(data.error || "Failed to save module")
      }
    } catch (err: any) {
      alert(err.message || "Failed to save module")
    } finally {
      setSavingModule(false)
    }
  }

  const handleDeleteModule = async (mId: string) => {
    const confirm = await MySwal.fire({
      icon: "warning",
      title: "Delete Module?",
      text: "This will remove the module group. Lessons in this module will be preserved.",
      showCancelButton: true,
      confirmButtonText: "Yes, delete",
      cancelButtonText: "Cancel"
    })

    if (!confirm.isConfirmed) return

    try {
      const res = await fetch(`/api/admin/modules?moduleId=${mId}`, { method: "DELETE" })
      if (res.ok) {
        loadModulesForSelectedCourse(selectedModuleCourseId)
        MySwal.fire({
          icon: "success",
          title: "Module Deleted",
          toast: true,
          position: "top-end",
          showConfirmButton: false,
          timer: 2000
        })
      } else {
        const data = await res.json()
        alert(data.error || "Failed to delete module")
      }
    } catch (err: any) {
      alert(err.message || "Failed to delete module")
    }
  }

  const handleOpenAssignLessons = (mod: any) => {
    setTargetAssignModule(mod)
    const targetModId = mod?.module_id || mod?.id
    const currentlyAssigned = modulesTabLessons
      .filter((l) => (l.module_id === targetModId))
      .map((l) => l.lesson_id || l.id)
    setAssignLessonIds(currentlyAssigned)
  }

  const handleResetAssignLessons = () => {
    if (!targetAssignModule) return
    const targetModId = targetAssignModule.module_id || targetAssignModule.id
    const currentlyAssigned = modulesTabLessons
      .filter((l) => (l.module_id === targetModId))
      .map((l) => l.lesson_id || l.id)
    setAssignLessonIds(currentlyAssigned)
  }

  const handleCloseAssignModal = () => {
    setTargetAssignModule(null)
    setAssignLessonIds([])
  }

  const handleSaveAssignLessons = async (e?: React.FormEvent) => {
    if (e) e.preventDefault()
    if (!targetAssignModule || !selectedModuleCourseId) return
    setSavingAssign(true)
    try {
      const targetModId = targetAssignModule.module_id || targetAssignModule.id
      const res = await fetch("/api/admin/modules", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          module_id: targetModId,
          selected_lesson_ids: assignLessonIds
        })
      })

      if (res.ok) {
        handleCloseAssignModal()
        loadModulesForSelectedCourse(selectedModuleCourseId)
        MySwal.fire({
          icon: "success",
          title: "Lessons Assigned to Module!",
          toast: true,
          position: "top-end",
          showConfirmButton: false,
          timer: 2000
        })
      } else {
        const data = await res.json().catch(() => ({}))
        alert(data.error || "Failed to assign lessons")
      }
    } catch (err: any) {
      alert(err.message || "Failed to assign lessons")
    } finally {
      setSavingAssign(false)
    }
  }

  // Projects CRUD States
  const [showProjectModal, setShowProjectModal] = useState(false)
  const [editingProject, setEditingProject] = useState<any | null>(null)
  const [projectForm, setProjectForm] = useState({
    title: "",
    slug: "",
    description: "",
    image: "",
    category: "",
    software: "",
    is_featured: false,
    year: "",
    location: "",
    price: "",
    client: "",
    scope: "",
    features: "",
    challenges: "",
    solutions: "",
    behance_url: ""
  })
  const [isSyncingBehance, setIsSyncingBehance] = useState(false)
  const [showBehanceImportModal, setShowBehanceImportModal] = useState(false)
  const [behanceImportUrlsText, setBehanceImportUrlsText] = useState("")
  const [behanceImportYear, setBehanceImportYear] = useState(new Date().getFullYear().toString())
  const [isImportingBehanceUrls, setIsImportingBehanceUrls] = useState(false)
  const [projectPage, setProjectPage] = useState(1)
  const [projectPageSize, setProjectPageSize] = useState<number>(DEFAULT_ADMIN_PROJECTS_PAGE_SIZE)
  const [projectSearchInput, setProjectSearchInput] = useState("")
  const [debouncedProjectSearch, setDebouncedProjectSearch] = useState("")
  const [projectCategoryFilter, setProjectCategoryFilter] = useState("All")
  const [projectSourceFilter, setProjectSourceFilter] = useState<AdminProjectSourceFilter>("all")
  const [loadingEditProjectId, setLoadingEditProjectId] = useState<string | null>(null)

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedProjectSearch(projectSearchInput)
    }, 300)
    return () => clearTimeout(timer)
  }, [projectSearchInput])

  const projectsPageQuery = useAdminProjectsPage({
    enabled: activeTab === "projects",
    page: projectPage,
    pageSize: projectPageSize,
    search: debouncedProjectSearch,
    category: projectCategoryFilter,
    source: projectSourceFilter,
  })
  const paginatedProjects = (projectsPageQuery.data?.items ?? []) as AdminProjectRow[]
  const totalFilteredProjects = projectsPageQuery.data?.totalCount ?? 0
  const totalProjectPages = calculateTotalPages(totalFilteredProjects, projectPageSize)
  const safeProjectPage = clampPage(projectPage, totalProjectPages)
  const [uploadingImage, setUploadingImage] = useState(false)
  const [uploadingLessonAsset, setUploadingLessonAsset] = useState(false)
  const [uploadingLessonThumbnail, setUploadingLessonThumbnail] = useState(false)

  // Student Work Showcase states
  const [showStudentWorkModal, setShowStudentWorkModal] = useState(false)
  const [editingStudentWork, setEditingStudentWork] = useState<any | null>(null)
  const [studentWorkForm, setStudentWorkForm] = useState({
    title: "",
    slug: "",
    description: "",
    student_id: "",
    student_name: "",
    cover_image_url: "",
    media_urls: "",
    architecture_field: "Residential",
    software_used: "SketchUp, Photoshop",
    is_published: true
  })
  const [uploadingStudentWorkImage, setUploadingStudentWorkImage] = useState(false)
  const [uploadingStudentWorkGallery, setUploadingStudentWorkGallery] = useState(false)

  // YouTube Videos CRUD states
  const addVideoMutation = useAddYoutubeVideoMutation()
  const updateVideoMutation = useUpdateYoutubeVideoMutation()
  const deleteVideoMutation = useDeleteYoutubeVideoMutation()
  
  const [showVideoModal, setShowVideoModal] = useState(false)
  const [editingVideo, setEditingVideo] = useState<YoutubeVideo | null>(null)
  const [videoInputUrl, setVideoInputUrl] = useState("")
  const [isFetchingVideoInfo, setIsFetchingVideoInfo] = useState(false)
  const [videoSearchQuery, setVideoSearchQuery] = useState("")
  const [videoCategoryFilter, setVideoCategoryFilter] = useState("All")
  const [isSyncingVideos, setIsSyncingVideos] = useState(false)
  const [videoForm, setVideoForm] = useState({
    video_id: "",
    title: "",
    description: "",
    category: "Photoshop",
    is_featured: false,
    published_at: ""
  })

  const [manualAccessEmail, setManualAccessEmail] = useState("")
  const [manualAccessCourseId, setManualAccessCourseId] = useState("")
  const [isSavingManualAccess, setIsSavingManualAccess] = useState(false)

  // Payments / Accounting page states
  const [paymentSearch, setPaymentSearch] = useState("")
  const [paymentStatusFilter, setPaymentStatusFilter] = useState<"all" | "completed" | "pending" | "failed" | "expired">("all")
  const [paymentCourseFilter, setPaymentCourseFilter] = useState<string>("all")
  const [paymentPage, setPaymentPage] = useState(1)
  const paymentsPerPage = 10
  const [isApprovingTx, setIsApprovingTx] = useState<string | null>(null)
  const [bakongTokenHealth, setBakongTokenHealth] = useState<{
    status: string
    expiresAt: string | null
    daysRemaining: number | null
  } | null>(null)
  const [awaitingKhqrSessions, setAwaitingKhqrSessions] = useState<any[]>([])
  const [isReconcilingKhqr, setIsReconcilingKhqr] = useState(false)
  const [verifyingBillNumber, setVerifyingBillNumber] = useState<string | null>(null)
  const [paymentSubTab, setPaymentSubTab] = useState<"ledger" | "analytics">("ledger")
  const [selectedCoursePaymentsId, setSelectedCoursePaymentsId] = useState<string | null>(null)
  const [paymentAnalyticsSort, setPaymentAnalyticsSort] = useState<"students" | "revenue">("students")
  const [paymentAnalyticsSearch, setPaymentAnalyticsSearch] = useState("")
  const [paymentsDetailSearch, setPaymentsDetailSearch] = useState("")

  // Modules Tab State
  const [selectedModuleCourseId, setSelectedModuleCourseId] = useState<string>("")
  const [modulesTabModules, setModulesTabModules] = useState<any[]>([])
  const [loadingModulesTab, setLoadingModulesTab] = useState<boolean>(false)
  const [modulesTabLessons, setModulesTabLessons] = useState<any[]>([])

  const loadModulesForSelectedCourse = async (cId: string) => {
    if (!cId) return
    setLoadingModulesTab(true)
    try {
      const res = await fetch(`/api/admin/modules?courseId=${encodeURIComponent(cId)}`)
      if (res.ok) {
        const json = await res.json()
        if (json.success && Array.isArray(json.modules)) {
          setModulesTabModules(json.modules)
        }
      }
      const lesRes = await fetch(`/api/admin/lessons?courseId=${encodeURIComponent(cId)}`)
      if (lesRes.ok) {
        const lesJson = await lesRes.json()
        if (lesJson.success && Array.isArray(lesJson.lessons)) {
          setModulesTabLessons(lesJson.lessons)
        }
      }
    } catch (err) {
      console.error("Failed to load modules tab data:", err)
    } finally {
      setLoadingModulesTab(false)
    }
  }

  useEffect(() => {
    if (courses.length > 0 && !selectedModuleCourseId) {
      const firstId = courses[0].course_id || courses[0].id
      setSelectedModuleCourseId(firstId)
    }
  }, [courses, selectedModuleCourseId])

  useEffect(() => {
    if (activeTab === "modules" && selectedModuleCourseId) {
      loadModulesForSelectedCourse(selectedModuleCourseId)
    }
  }, [activeTab, selectedModuleCourseId])

  const router = useRouter()
  const supabase = createClient()

  // Guard routing client-side (as backup to server middleware)
  useEffect(() => {
    if (!loading) {
      if (!user) {
        router.push("/login")
      } else if (profile?.role !== 'admin') {
        router.push("/")
      }
    }
  }, [user, profile, loading, router])



  // Filtered submissions for the Submissions tab
  const filteredSubmissions = submissions.filter((sub: any) => {
    if (submissionFilter === "pending" && sub.status === "graded") return false
    if (submissionFilter === "graded" && sub.status !== "graded") return false
    const name = (sub.profiles?.full_name || "").toLowerCase()
    const q = submissionSearch.trim().toLowerCase()
    if (q && !name.includes(q)) return false
    return true
  })

  // Promoting a user role to Admin or Instructor
  const handleUpdateRole = async (targetUserId: string, newRole: 'student' | 'instructor' | 'admin') => {
    try {
      const { error } = await supabase
        .from('profiles')
        .update({ role: newRole })
        .eq('id', targetUserId)

      if (error) throw error
      
      invalidateAll()
      MySwal.fire({ icon: 'success', title: 'Updated!', text: `User role successfully updated to ${newRole}!` })
    } catch (err: any) {
      MySwal.fire({ icon: 'error', title: 'Error', text: `Failed to update user role: ${err.message}` })
    }
  }

  // Grading a student submission via server API so bonus XP is awarded idempotently.
  const handleGradeSubmission = async (
    submissionId: string,
    score: number,
    feedback: string
  ) => {
    try {
      const res = await fetch(`/api/admin/submissions/${encodeURIComponent(submissionId)}/grade`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ score, feedback: feedback.trim() }),
      })
      const json = await res.json().catch(() => ({}))
      if (!res.ok) {
        throw new Error(json.error || 'Failed to grade submission')
      }

      invalidateAll()
      const xpNote = json.xpAwarded > 0 ? ` (+${json.xpAwarded} XP awarded)` : ''
      MySwal.fire({ icon: 'success', title: 'Graded!', text: `Submission successfully graded${xpNote}!` })
    } catch (err: any) {
      MySwal.fire({ icon: 'error', title: 'Error', text: `Failed to grade submission: ${err.message}` })
    }
  }

  // 1f. Save Manual Access / Pending Enrollment
  const handleSaveManualAccess = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!manualAccessEmail.trim() || !manualAccessCourseId) {
      MySwal.fire({ icon: 'warning', title: 'Validation Error', text: 'Please fill in both email and course.' })
      return
    }
    try {
      setIsSavingManualAccess(true)
      const emailVal = manualAccessEmail.trim().toLowerCase()
      
      const { error } = await supabase
        .from('pending_enrollments')
        .upsert({
          email: emailVal,
          course_id: manualAccessCourseId,
          status: 'completed'
        }, { onConflict: 'email,course_id' })

      if (error) throw error

      invalidateAll()
      setManualAccessEmail("")
      setManualAccessCourseId("")
      MySwal.fire({ icon: 'success', title: 'Access Granted!', text: 'Course access successfully registered.' })
    } catch (err: any) {
      MySwal.fire({ icon: 'error', title: 'Error', text: `Failed to grant course access: ${err.message}` })
    } finally {
      setIsSavingManualAccess(false)
    }
  }

  const loadBakongAdminStatus = useCallback(async () => {
    try {
      const res = await fetch('/api/admin/payments')
      if (!res.ok) return
      const data = await res.json()
      if (data.tokenHealth) {
        setBakongTokenHealth(data.tokenHealth)
      }
      if (Array.isArray(data.awaitingSessions)) {
        setAwaitingKhqrSessions(data.awaitingSessions)
      }
    } catch (err) {
      console.warn('Failed to load Bakong admin status:', err)
    }
  }, [])

  useEffect(() => {
    if (activeTab === 'payments') {
      loadBakongAdminStatus()
    }
  }, [activeTab, loadBakongAdminStatus])

  const handleVerifyBakongBill = async (billNumber: string) => {
    try {
      setVerifyingBillNumber(billNumber)
      const res = await fetch('/api/admin/payments', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'verify_bakong', billNumber })
      })
      const json = await res.json().catch(() => ({}))
      if (!res.ok) {
        throw new Error(json.message || json.error || 'Verification failed')
      }
      invalidateAll()
      await loadBakongAdminStatus()
      MySwal.fire({
        icon: json.outcome === 'completed' ? 'success' : 'info',
        title: json.outcome === 'completed' ? 'Payment Verified & Completed' : 'Bakong Check Result',
        text: json.message || `Status: ${json.status}`
      })
    } catch (err: any) {
      MySwal.fire({
        icon: 'error',
        title: 'Bakong Verification Error',
        text: err.message || 'Could not verify with Bakong OpenAPI'
      })
    } finally {
      setVerifyingBillNumber(null)
    }
  }

  const handleReconcileKhqr = async () => {
    try {
      setIsReconcilingKhqr(true)
      const res = await fetch('/api/admin/payments', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'reconcile_pending' })
      })
      const json = await res.json().catch(() => ({}))
      if (!res.ok) {
        throw new Error(json.message || json.error || 'Reconciliation failed')
      }
      invalidateAll()
      await loadBakongAdminStatus()
      const s = json.summary || {}
      MySwal.fire({
        icon: s.completed > 0 ? 'success' : 'info',
        title: 'KHQR Reconciliation Complete',
        text: `Checked ${s.checked ?? 0}: ${s.completed ?? 0} completed, ${s.stillWaiting ?? 0} awaiting payment, ${s.expired ?? 0} expired, ${s.failed ?? 0} failed.`
      })
    } catch (err: any) {
      MySwal.fire({
        icon: 'error',
        title: 'Reconciliation Failed',
        text: err.message || 'Could not reconcile KHQR sessions'
      })
    } finally {
      setIsReconcilingKhqr(false)
    }
  }

  // Manual accountant action: complete pending payment transaction and trigger enrollment
  const handleManualCompletePayment = async (txId: string, studentName: string, amount: number) => {
    const result = await MySwal.fire({
      title: 'Approve Payment Manually?',
      text: `Are you sure you want to approve the pending payment of $${amount.toFixed(2)} USD from ${studentName}? This will activate their course enrollment or subscription.`,
      icon: 'question',
      showCancelButton: true,
      confirmButtonText: 'Yes, Approve',
      cancelButtonText: 'No, Cancel'
    })

    if (!result.isConfirmed) return

    try {
      setIsApprovingTx(txId)
      const response = await fetch('/api/admin/payments', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ transactionId: txId })
      })

      if (!response.ok) {
        const errJson = await response.json().catch(() => ({}))
        throw new Error(errJson.error || 'Server returned error')
      }

      invalidateAll()
      MySwal.fire({ icon: 'success', title: 'Payment Approved!', text: 'Transaction completed and student enrolled.' })
    } catch (err: any) {
      MySwal.fire({ icon: 'error', title: 'Approval Failed', text: `Failed to approve payment: ${err.message}` })
    } finally {
      setIsApprovingTx(null)
    }
  }

  // 1h. Approve Manual Access / Pending Enrollment
  const handleApproveManualAccess = async (pendingId: string) => {
    try {
      const { error } = await supabase
        .from('pending_enrollments')
        .update({
          status: 'completed',
          updated_at: new Date().toISOString()
        })
        .eq('id', pendingId)

      if (error) throw error

      invalidateAll()
      MySwal.fire({ icon: 'success', title: 'Approved!', text: 'Course access has been approved and unlocked.' })
    } catch (err: any) {
      MySwal.fire({ icon: 'error', title: 'Error', text: `Failed to approve course access: ${err.message}` })
    }
  }

  // 1g. Revoke Manual Access / Delete Pending Enrollment
  const handleDeleteManualAccess = async (pendingId: string, email: string, courseId: string) => {
    const result = await MySwal.fire({
      title: 'Revoke Course Access?',
      text: `Are you sure you want to revoke manual access for ${email}? This will also delete any active enrollments for this course.`,
      icon: 'warning',
      showCancelButton: true,
      confirmButtonText: 'Yes, revoke',
      cancelButtonText: 'No, cancel'
    })
    
    if (!result.isConfirmed) return

    try {
      // 1. Delete from pending_enrollments
      const { error: pendingErr } = await supabase
        .from('pending_enrollments')
        .delete()
        .eq('id', pendingId)
      if (pendingErr) throw pendingErr

      // 2. Also delete from active course_enrollments if they have one
      const { data: profile } = await supabase
        .from('profiles')
        .select('id')
        .eq('email', email)
        .maybeSingle()

      if (profile) {
        await supabase
          .from('course_enrollments')
          .delete()
          .eq('student_id', profile.id)
          .eq('course_id', courseId)
      }

      invalidateAll()
      MySwal.fire({ icon: 'success', title: 'Revoked!', text: 'Access has been successfully revoked.' })
    } catch (err: any) {
      MySwal.fire({ icon: 'error', title: 'Error', text: `Failed to revoke access: ${err.message}` })
    }
  }

  // 1. Save Pricing Plan
  const handleSavePlan = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!selectedPlan) return
    try {
      setIsSavingPlan(true)
      const { error } = await supabase
        .from('subscription_plans')
        .update({
          name: editPlanName,
          plan_code: editPlanCode.toUpperCase().trim(),
          price_usd: parseFloat(editPlanPrice),
          billing_interval: editPlanInterval,
          is_active: editPlanActive
        })
        .eq('plan_id', selectedPlan.plan_id)

      if (error) throw error
      
      invalidateAll()
      setSelectedPlan(null)
      MySwal.fire({ icon: 'success', title: 'Saved!', text: "Plan details saved successfully!" })
    } catch (err: any) {
      MySwal.fire({ icon: 'error', title: 'Error', text: `Failed to save plan: ${err.message}` })
    } finally {
      setIsSavingPlan(false)
    }
  }

  // 1b. Create Plan
  const handleCreatePlan = async (e: React.FormEvent) => {
    e.preventDefault()
    try {
      const { error } = await supabase
        .from('subscription_plans')
        .insert({
          name: planForm.name,
          plan_code: planForm.code.toUpperCase().trim(),
          price_usd: parseFloat(planForm.price),
          billing_interval: planForm.interval,
          is_active: planForm.is_active
        })
      if (error) throw error
      await MySwal.fire({ icon: 'success', title: 'Created!', text: "Plan created successfully!" })
      setShowPlanModal(false)
      invalidateAll()
    } catch (err: any) {
      MySwal.fire({ icon: 'error', title: 'Error', text: `Failed to create plan: ${err.message}` })
    }
  }

  // 1c. Delete Plan
  const handleDeletePlan = async (planId: number) => {
    const result = await MySwal.fire({
      title: 'Delete Plan?',
      text: 'Are you sure you want to delete this pricing plan? Existing user subscriptions may be affected!',
      icon: 'warning',
      showCancelButton: true,
      confirmButtonText: 'Yes, delete it',
      cancelButtonText: 'No, cancel'
    })
    
    if (!result.isConfirmed) return

    try {
      const { error } = await supabase
        .from('subscription_plans')
        .delete()
        .eq('plan_id', planId)
      if (error) throw error
      await MySwal.fire({ icon: 'success', title: 'Deleted!', text: "Plan deleted successfully!" })
      invalidateAll()
    } catch (err: any) {
      MySwal.fire({ icon: 'error', title: 'Error', text: `Failed to delete plan: ${err.message}` })
    }
  }

  // 1d. Create Promo Code
  const handleCreatePromo = async (e: React.FormEvent) => {
    e.preventDefault()
    try {
      const maxVal = promoForm.max.trim() ? parseInt(promoForm.max) : null
      const expiryVal = promoForm.expiry.trim() ? new Date(promoForm.expiry).toISOString() : null

      const { error } = await supabase
        .from('promo_codes')
        .insert({
          code: promoForm.code.toUpperCase().trim(),
          discount_type: promoForm.type,
          discount_value: parseFloat(promoForm.value),
          max_redemptions: maxVal,
          expires_at: expiryVal,
          is_active: promoForm.is_active
        })
      if (error) throw error
      await MySwal.fire({ icon: 'success', title: 'Created!', text: "Promo code created successfully!" })
      setShowPromoModal(false)
      invalidateAll()
    } catch (err: any) {
      MySwal.fire({ icon: 'error', title: 'Error', text: `Failed to create promo code: ${err.message}` })
    }
  }

  // 1e. Delete Promo Code
  const handleDeletePromo = async (code: string) => {
    const result = await MySwal.fire({
      title: 'Delete Promo Code?',
      text: `Are you sure you want to delete promo code ${code}?`,
      icon: 'warning',
      showCancelButton: true,
      confirmButtonText: 'Yes, delete it',
      cancelButtonText: 'No, cancel'
    })

    if (!result.isConfirmed) return

    try {
      const { error } = await supabase
        .from('promo_codes')
        .delete()
        .eq('code', code)
      if (error) throw error
      await MySwal.fire({ icon: 'success', title: 'Deleted!', text: "Promo code deleted successfully!" })
      invalidateAll()
    } catch (err: any) {
      MySwal.fire({ icon: 'error', title: 'Error', text: `Failed to delete promo code: ${err.message}` })
    }
  }

  // Testimonials CRUD (homepage carousel - RLS already authorizes admin writes)
  const handleSaveTestimonial = async (e: React.FormEvent) => {
    e.preventDefault()
    try {
      const payload = {
        name: testimonialForm.name.trim(),
        role: testimonialForm.role.trim(),
        organization: testimonialForm.organization.trim(),
        text: testimonialForm.text.trim()
      }
      if (!payload.name || !payload.role || !payload.organization || !payload.text) {
        MySwal.fire({ icon: 'warning', title: 'Required Fields', text: "All fields are required." })
        return
      }

      if (editingTestimonialId) {
        const { error } = await supabase
          .from('testimonials')
          .update(payload)
          .eq('id', editingTestimonialId)
        if (error) throw error
        await MySwal.fire({ icon: 'success', title: 'Updated!', text: "Testimonial updated successfully!" })
      } else {
        const { error } = await supabase
          .from('testimonials')
          .insert(payload)
        if (error) throw error
        await MySwal.fire({ icon: 'success', title: 'Created!', text: "Testimonial created successfully!" })
      }
      setShowTestimonialModal(false)
      invalidateAll()
    } catch (err: any) {
      MySwal.fire({ icon: 'error', title: 'Error', text: `Failed to save testimonial: ${err.message}` })
    }
  }

  const handleDeleteTestimonial = async (id: string, name: string) => {
    const result = await MySwal.fire({
      title: 'Delete Testimonial?',
      text: `Are you sure you want to delete the testimonial from ${name}?`,
      icon: 'warning',
      showCancelButton: true,
      confirmButtonText: 'Yes, delete it',
      cancelButtonText: 'No, cancel'
    })

    if (!result.isConfirmed) return

    try {
      const { error } = await supabase
        .from('testimonials')
        .delete()
        .eq('id', id)
      if (error) throw error
      await MySwal.fire({ icon: 'success', title: 'Deleted!', text: "Testimonial deleted successfully!" })
      invalidateAll()
    } catch (err: any) {
      MySwal.fire({ icon: 'error', title: 'Error', text: `Failed to delete testimonial: ${err.message}` })
    }
  }



  // Delete Course
  const handleDeleteCourse = async (cId: string) => {
    const result = await MySwal.fire({
      title: 'Delete Course?',
      text: 'Are you sure you want to delete this course? This will remove all lesson references.',
      icon: 'warning',
      showCancelButton: true,
      confirmButtonText: 'Yes, delete it',
      cancelButtonText: 'No, cancel'
    })

    if (!result.isConfirmed) return

    try {
      const { error } = await supabase
        .from('courses')
        .delete()
        .eq('course_id', cId)

      if (error) throw error
      await MySwal.fire({ icon: 'success', title: 'Deleted!', text: "Course deleted successfully!" })
      invalidateAll()
    } catch (err: any) {
      MySwal.fire({
        icon: 'error',
        title: 'Failed to Delete Course',
        html: `Failed to delete course: ${err.message}<br/><br/><strong>Tip:</strong> If students have already submitted exercises for this course, you must delete their submissions or apply the cascade-delete database migration.`
      })
    }
  }

  // 3. Save Lesson (Create or Edit)
  const handleSaveLesson = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!activeSyllabusCourse) return
    const courseId = activeSyllabusCourse.course_id || activeSyllabusCourse.id
    try {
      const finalAssetPayload = serializeResourceItems(resourceItems)

      const response = await fetch('/api/admin/lessons', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          lesson_id: editingLesson?.lesson_id,
          course_id: courseId,
          title: lessonForm.title,
          video_source_type: lessonForm.source || 'direct',
          video_external_id: lessonForm.video_url,
          duration_minutes: Math.round(parseInt(lessonForm.duration) / 60),
          order_index: parseInt(lessonForm.index),
          downloadable_asset_url: finalAssetPayload,
          thumbnail_url: lessonForm.thumbnail_url,
          module_id: editingLesson?.module_id || (lessonForm as any).module_id || undefined
        })
      })

      if (!response.ok) {
        const errJson = await response.json().catch(() => ({}))
        throw new Error(errJson.error || 'Admin API error')
      }
      await MySwal.fire({
        icon: 'success',
        title: 'Success!',
        text: editingLesson ? "Lesson updated successfully!" : "Lesson added to module successfully!"
      })

      setShowLessonModal(false)
      setEditingLesson(null)
      invalidateAll()
    } catch (err: any) {
      MySwal.fire({ icon: 'error', title: 'Error', text: `Failed to save lesson: ${err.message}` })
    }
  }

  // Delete Lesson
  const handleDeleteLesson = async (lId: string) => {
    const result = await MySwal.fire({
      title: 'Delete Lesson?',
      text: 'Are you sure you want to delete this lesson module?',
      icon: 'warning',
      showCancelButton: true,
      confirmButtonText: 'Yes, delete it',
      cancelButtonText: 'No, cancel'
    })

    if (!result.isConfirmed) return

    try {
      const response = await fetch(`/api/admin/lessons?lessonId=${encodeURIComponent(lId)}`, {
        method: 'DELETE'
      })
      if (!response.ok) {
        const errJson = await response.json().catch(() => ({}))
        throw new Error(errJson.error || 'Admin API error')
      }
      await MySwal.fire({ icon: 'success', title: 'Deleted!', text: "Lesson deleted successfully!" })
      invalidateAll()
    } catch (err: any) {
      MySwal.fire({ icon: 'error', title: 'Error', text: `Failed to delete lesson: ${err.message}` })
    }
  }

  // Upload Lesson Attachment File
  const handleLessonAssetUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return

    setUploadingLessonAsset(true)
    try {
      const fileName = generateLessonAssetFileName(file.name)
      const filePath = `lesson-resources/${fileName}`

      const { error: uploadError } = await supabase.storage
        .from('projects')
        .upload(filePath, file)

      if (uploadError) throw uploadError

      const { data } = supabase.storage
        .from('projects')
        .getPublicUrl(filePath)

      setLessonForm(prev => ({ ...prev, downloadable_asset_url: data.publicUrl }))
    } catch (err: any) {
      MySwal.fire({ icon: 'error', title: 'Upload Failed', text: `Asset upload failed: ${err.message}` })
    } finally {
      setUploadingLessonAsset(false)
    }
  }

  // Upload Lesson Cover Image / Thumbnail File
  const handleLessonThumbnailUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return

    setUploadingLessonThumbnail(true)
    try {
      const fileName = generateLessonThumbnailFileName(file.name)
      const filePath = `lesson-thumbnails/${fileName}`

      const { error: uploadError } = await supabase.storage
        .from('projects')
        .upload(filePath, file)

      if (uploadError) throw uploadError

      const { data } = supabase.storage
        .from('projects')
        .getPublicUrl(filePath)

      setLessonForm(prev => ({ ...prev, thumbnail_url: data.publicUrl }))
    } catch (err: any) {
      MySwal.fire({ icon: 'error', title: 'Upload Failed', text: `Thumbnail upload failed: ${err.message}` })
    } finally {
      setUploadingLessonThumbnail(false)
    }
  }

  // Upload Project Image File
  const handleProjectImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return

    setUploadingImage(true)
    try {
      const fileName = generateProjectImageFileName(file.name)
      const filePath = `covers/${fileName}`

      const { error: uploadError } = await supabase.storage
        .from('projects')
        .upload(filePath, file)

      if (uploadError) throw uploadError

      const { data } = supabase.storage
        .from('projects')
        .getPublicUrl(filePath)

      setProjectForm(prev => ({ ...prev, image: data.publicUrl }))
    } catch (err: any) {
      MySwal.fire({ icon: 'error', title: 'Upload Failed', text: `Upload failed: ${err.message}` })
    } finally {
      setUploadingImage(false)
    }
  }

  // 4. Save Project (Create or Edit)
  const handleSaveProject = async (e: React.FormEvent) => {
    e.preventDefault()
    const projectSlug = projectForm.slug.trim()
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(projectSlug)) {
      MySwal.fire({
        icon: 'error',
        title: 'Invalid Slug',
        text: 'Invalid slug. Use only lowercase letters, numbers and hyphens - e.g. "modern-concrete-villa". Do not paste a URL here.'
      })
      return
    }
    const featuresArr = projectForm.features.split(',').map((f: any) => f.trim()).filter(Boolean)
    const challengesArr = projectForm.challenges.split(',').map((c: any) => c.trim()).filter(Boolean)
    const solutionsArr = projectForm.solutions.split(',').map((s: any) => s.trim()).filter(Boolean)

    const rawBehanceUrl = projectForm.behance_url.trim()
    let normalizedBehanceUrl: string | null = null
    let derivedBehanceId: string | null = editingProject?.behance_id || null

    if (rawBehanceUrl) {
      normalizedBehanceUrl = normalizeBehanceUrl(rawBehanceUrl)
      derivedBehanceId = extractBehanceId(rawBehanceUrl)
      if (!normalizedBehanceUrl || !derivedBehanceId) {
        MySwal.fire({
          icon: 'error',
          title: 'Invalid Behance URL',
          text: 'Please provide a valid Behance gallery URL (e.g. https://www.behance.net/gallery/259926371/BLACKFRAME-CABIN) or leave it blank.'
        })
        return
      }
    }

    try {
      if (editingProject) {
        // Update
        const { error } = await supabase
          .from('projects')
          .update({
            title: projectForm.title,
            slug: projectSlug,
            description: projectForm.description,
            cover_image_url: projectForm.image,
            category: projectForm.category,
            software_used: projectForm.software,
            is_featured: projectForm.is_featured,
            year: projectForm.year,
            location: projectForm.location,
            price: projectForm.price,
            client: projectForm.client,
            scope: projectForm.scope,
            features_json: featuresArr,
            challenges_json: challengesArr,
            solutions_json: solutionsArr,
            behance_url: normalizedBehanceUrl,
            behance_id: rawBehanceUrl ? derivedBehanceId : null
          })
          .eq('project_id', editingProject.project_id)

        if (error) throw error
        await MySwal.fire({ icon: 'success', title: 'Updated!', text: "Project updated successfully!" })
      } else {
        if (!user) {
          MySwal.fire({ icon: 'error', title: 'Authentication Error', text: "You must be signed in to publish a project." })
          return
        }
        // Create
        const { error } = await supabase
          .from('projects')
          .insert({
            title: projectForm.title,
            slug: projectSlug,
            description: projectForm.description,
            cover_image_url: projectForm.image,
            category: projectForm.category,
            software_used: projectForm.software,
            is_featured: projectForm.is_featured,
            created_by: user.id,
            year: projectForm.year,
            location: projectForm.location,
            price: projectForm.price,
            client: projectForm.client,
            scope: projectForm.scope,
            features_json: featuresArr,
            challenges_json: challengesArr,
            solutions_json: solutionsArr,
            behance_url: normalizedBehanceUrl,
            behance_id: rawBehanceUrl ? derivedBehanceId : null
          })

        if (error) throw error
        await MySwal.fire({ icon: 'success', title: 'Published!', text: "Project published successfully!" })
        setProjectPage(1)
      }

      setShowProjectModal(false)
      setEditingProject(null)
      invalidateAll()
    } catch (err: any) {
      MySwal.fire({ icon: 'error', title: 'Error', text: `Failed to save project: ${err.message}` })
    }
  }

  // Delete Project
  const handleDeleteProject = async (pId: string) => {
    const result = await MySwal.fire({
      title: 'Delete Project?',
      text: 'Are you sure you want to delete this project showcase?',
      icon: 'warning',
      showCancelButton: true,
      confirmButtonText: 'Yes, delete it',
      cancelButtonText: 'No, cancel'
    })

    if (!result.isConfirmed) return

    try {
      const { error } = await supabase
        .from('projects')
        .delete()
        .eq('project_id', pId)

      if (error) throw error
      if (paginatedProjects.length === 1 && safeProjectPage > 1) {
        setProjectPage((p) => Math.max(1, p - 1))
      }
      await MySwal.fire({ icon: 'success', title: 'Deleted!', text: "Project deleted successfully!" })
      invalidateAll()
    } catch (err: any) {
      MySwal.fire({ icon: 'error', title: 'Error', text: `Failed to delete project: ${err.message}` })
    }
  }

  // Fetch full project row on demand before opening the edit modal
  const handleOpenEditProject = async (project: AdminProjectRow) => {
    const rowId = project.project_id || project.id
    setLoadingEditProjectId(rowId)
    let fullProject: AdminProjectRow = project

    try {
      if (project.project_id) {
        const { data, error } = await supabase
          .from('projects')
          .select('*')
          .eq('project_id', project.project_id)
          .single()

        if (!error && data) {
          fullProject = data as AdminProjectRow
        }
      }
    } catch {
      // Fall back to summary row fields if detail fetch fails transiently
    } finally {
      setLoadingEditProjectId(null)
    }

    setEditingProject(fullProject)
    setProjectForm({
      title: fullProject.title,
      slug: fullProject.slug || fullProject.id || "",
      description: fullProject.description || "",
      image: fullProject.cover_image_url || fullProject.image || "",
      category: fullProject.category || "Interior",
      software: (fullProject.software_used ?? fullProject.software ?? "") as string,
      is_featured: !!fullProject.is_featured,
      year: fullProject.year || "",
      location: fullProject.location || "",
      price: fullProject.price || "",
      client: fullProject.client || "",
      scope: fullProject.scope || "",
      features: Array.isArray(fullProject.features_json)
        ? fullProject.features_json.join(', ')
        : (Array.isArray(fullProject.details?.features) ? fullProject.details.features.join(', ') : ""),
      challenges: Array.isArray(fullProject.challenges_json)
        ? fullProject.challenges_json.join(', ')
        : (Array.isArray(fullProject.details?.challenges) ? fullProject.details.challenges.join(', ') : ""),
      solutions: Array.isArray(fullProject.solutions_json)
        ? fullProject.solutions_json.join(', ')
        : (Array.isArray(fullProject.details?.solutions) ? fullProject.details.solutions.join(', ') : ""),
      behance_url: fullProject.behance_url || ""
    })
    setShowProjectModal(true)
  }

  // Synchronize latest public projects from Behance RSS feed
  const handleSyncBehanceProjects = async () => {
    const result = await MySwal.fire({
      title: 'Sync Behance Projects?',
      text: 'This will import new public projects from your Behance feed. Existing projects and Admin edits will never be overwritten.',
      icon: 'info',
      showCancelButton: true,
      confirmButtonText: 'Yes, sync now',
      cancelButtonText: 'Cancel'
    })

    if (!result.isConfirmed) return

    setIsSyncingBehance(true)
    try {
      const res = await fetch('/api/behance/sync', { method: 'POST' })
      const data = await res.json()

      if (!res.ok) {
        throw new Error(data.error || 'Behance sync failed')
      }

      await MySwal.fire({
        icon: 'success',
        title: 'Behance Sync Complete!',
        text: data.message || `Synced ${data.inserted ?? 0} new projects.`
      })
      if ((data.inserted ?? 0) > 0) {
        setProjectPage(1)
      }
      invalidateAll()
    } catch (err: any) {
      MySwal.fire({
        icon: 'error',
        title: 'Sync Failed',
        text: err.message || 'An error occurred during Behance synchronization.'
      })
    } finally {
      setIsSyncingBehance(false)
    }
  }

  // Batch import older Behance gallery URLs via public embed metadata
  const handleImportBehanceUrls = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!behanceImportUrlsText.trim()) {
      MySwal.fire({
        icon: 'warning',
        title: 'URLs Required',
        text: 'Please paste at least one Behance project URL.'
      })
      return
    }

    setIsImportingBehanceUrls(true)
    try {
      const res = await fetch('/api/behance/import', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          urlsText: behanceImportUrlsText,
          defaultYear: behanceImportYear,
        })
      })
      const data = await res.json()

      if (!res.ok) {
        throw new Error(data.error || 'Behance URL import failed')
      }

      const failedList: Array<{ line: string; reason: string }> = Array.isArray(data.failed)
        ? data.failed
        : []
      const failedPreview = failedList
        .slice(0, 5)
        .map((item) => `• ${item.line}: ${item.reason}`)
        .join('\n')
      const summary = failedPreview
        ? `${data.message}\n\nFailed:\n${failedPreview}${failedList.length > 5 ? `\n...and ${failedList.length - 5} more.` : ''}`
        : data.message

      if ((data.inserted ?? 0) > 0 || failedList.length === 0) {
        setShowBehanceImportModal(false)
        setBehanceImportUrlsText("")
      }
      if ((data.inserted ?? 0) > 0) {
        setProjectPage(1)
      }
      invalidateAll()

      await MySwal.fire({
        icon: failedList.length > 0 && (data.inserted ?? 0) === 0 ? 'warning' : 'success',
        title: 'Behance Import Complete',
        text: summary
      })
    } catch (err: any) {
      MySwal.fire({
        icon: 'error',
        title: 'Import Failed',
        text: err.message || 'An error occurred while importing Behance URLs.'
      })
    } finally {
      setIsImportingBehanceUrls(false)
    }
  }

  // Upload student showcase cover image
  const handleStudentWorkImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return

    setUploadingStudentWorkImage(true)
    try {
      const fileName = generateProjectImageFileName(file.name)
      const filePath = `student-showcase/${fileName}`

      const { error: uploadError } = await supabase.storage
        .from('student-showcase')
        .upload(filePath, file)

      if (uploadError) throw uploadError

      const { data } = supabase.storage
        .from('student-showcase')
        .getPublicUrl(filePath)

      setStudentWorkForm(prev => ({ ...prev, cover_image_url: data.publicUrl }))
    } catch (err: any) {
      MySwal.fire({ icon: 'error', title: 'Upload Failed', text: `Upload failed: ${err.message}` })
    } finally {
      setUploadingStudentWorkImage(false)
    }
  }

  // Upload student showcase gallery image
  const handleStudentWorkGalleryUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files
    if (!files || files.length === 0) return

    setUploadingStudentWorkGallery(true)
    try {
      const urls: string[] = []
      for (let i = 0; i < files.length; i++) {
        const file = files[i]
        const fileName = generateProjectImageFileName(file.name)
        const filePath = `student-showcase/${fileName}`

        const { error: uploadError } = await supabase.storage
          .from('student-showcase')
          .upload(filePath, file)

        if (uploadError) throw uploadError

        const { data } = supabase.storage
          .from('student-showcase')
          .getPublicUrl(filePath)

        urls.push(data.publicUrl)
      }

      setStudentWorkForm(prev => {
        const existing = prev.media_urls ? prev.media_urls.split(',').map(u => u.trim()).filter(Boolean) : []
        return {
          ...prev,
          media_urls: [...existing, ...urls].join(', ')
        }
      })
    } catch (err: any) {
      MySwal.fire({ icon: 'error', title: 'Upload Failed', text: `Upload failed: ${err.message}` })
    } finally {
      setUploadingStudentWorkGallery(false)
    }
  }

  // Save student showcase post
  const handleSaveStudentWork = async (e: React.FormEvent) => {
    e.preventDefault()
    const postSlug = studentWorkForm.slug.trim()
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(postSlug)) {
      MySwal.fire({
        icon: 'error',
        title: 'Invalid Slug',
        text: 'Invalid slug. Use only lowercase letters, numbers and hyphens - e.g. "concrete-villa-design".'
      })
      return
    }

    if (!studentWorkForm.cover_image_url) {
      MySwal.fire({
        icon: 'error',
        title: 'Cover Image Required',
        text: 'Please upload a cover image.'
      })
      return
    }

    const mediaUrlsArr = studentWorkForm.media_urls.split(',').map((u: any) => u.trim()).filter(Boolean)

    try {
      if (editingStudentWork) {
        // Update
        const { error } = await supabase
          .from('student_work_posts')
          .update({
            title: studentWorkForm.title,
            slug: postSlug,
            description: studentWorkForm.description,
            student_id: studentWorkForm.student_id || null,
            student_name: studentWorkForm.student_name,
            cover_image_url: studentWorkForm.cover_image_url,
            media_urls: mediaUrlsArr,
            architecture_field: studentWorkForm.architecture_field,
            software_used: studentWorkForm.software_used,
            is_published: studentWorkForm.is_published,
            updated_at: new Date().toISOString()
          })
          .eq('id', editingStudentWork.id)

        if (error) throw error
        await MySwal.fire({ icon: 'success', title: 'Updated!', text: "Showcase post updated successfully!" })
      } else {
        if (!user) {
          MySwal.fire({ icon: 'error', title: 'Authentication Error', text: "You must be signed in." })
          return
        }
        // Create
        const { error } = await supabase
          .from('student_work_posts')
          .insert({
            title: studentWorkForm.title,
            slug: postSlug,
            description: studentWorkForm.description,
            student_id: studentWorkForm.student_id || null,
            student_name: studentWorkForm.student_name,
            cover_image_url: studentWorkForm.cover_image_url,
            media_urls: mediaUrlsArr,
            architecture_field: studentWorkForm.architecture_field,
            software_used: studentWorkForm.software_used,
            is_published: studentWorkForm.is_published,
            created_by: user.id
          })

        if (error) throw error
        await MySwal.fire({ icon: 'success', title: 'Created!', text: "Showcase post created successfully!" })
      }

      setShowStudentWorkModal(false)
      setEditingStudentWork(null)
      invalidateAll()
    } catch (err: any) {
      MySwal.fire({ icon: 'error', title: 'Error', text: `Failed to save showcase: ${err.message}` })
    }
  }

  // Delete student showcase post
  const handleDeleteStudentWork = async (postId: string) => {
    const result = await MySwal.fire({
      title: 'Delete Showcase Post?',
      text: 'Are you sure you want to delete this student work showcase?',
      icon: 'warning',
      showCancelButton: true,
      confirmButtonText: 'Yes, delete it',
      cancelButtonText: 'No, cancel'
    })

    if (!result.isConfirmed) return

    try {
      const { error } = await supabase
        .from('student_work_posts')
        .delete()
        .eq('id', postId)

      if (error) throw error
      await MySwal.fire({ icon: 'success', title: 'Deleted!', text: "Showcase post deleted successfully!" })
      invalidateAll()
    } catch (err: any) {
      MySwal.fire({ icon: 'error', title: 'Error', text: `Failed to delete: ${err.message}` })
    }
  }

  // Fetch YouTube video details via oEmbed
  const handleFetchVideoInfo = async () => {
    if (!videoInputUrl.trim()) {
      MySwal.fire({ icon: 'warning', title: 'Input Required', text: 'Please enter a YouTube video URL or ID.' })
      return
    }

    setIsFetchingVideoInfo(true)
    try {
      const res = await fetch(`/api/youtube/info?url=${encodeURIComponent(videoInputUrl)}`)
      if (!res.ok) {
        const errJson = await res.json()
        throw new Error(errJson.error || 'Failed to fetch details')
      }
      const data = await res.json()
      setVideoForm((prev) => ({
        ...prev,
        video_id: data.video_id,
        title: data.title || prev.title
      }))
      
      if (data.is_fallback) {
        MySwal.fire({
          icon: 'info',
          title: 'Fetched with Fallback',
          text: 'Video ID parsed successfully. Title could not be fetched; please enter it manually.'
        })
      } else {
        MySwal.fire({
          icon: 'success',
          title: 'Success!',
          text: `Fetched video details: "${data.title}"`,
          timer: 2000,
          showConfirmButton: false
        })
      }
    } catch (err: any) {
      MySwal.fire({ icon: 'error', title: 'Fetch Error', text: err.message || 'Could not parse YouTube link.' })
    } finally {
      setIsFetchingVideoInfo(false)
    }
  }

  // Save YouTube Video
  const handleSaveVideo = async (e: React.FormEvent) => {
    e.preventDefault()

    if (!videoForm.video_id.trim()) {
      MySwal.fire({ icon: 'error', title: 'Video ID Required', text: 'Please provide a valid YouTube video ID.' })
      return
    }

    if (!videoForm.title.trim()) {
      MySwal.fire({ icon: 'error', title: 'Title Required', text: 'Please provide a title.' })
      return
    }

    try {
      if (editingVideo) {
        // Update mutation
        await updateVideoMutation.mutateAsync({
          id: editingVideo.id,
          video: {
            title: videoForm.title,
            description: videoForm.description,
            category: videoForm.category,
            is_featured: videoForm.is_featured,
            published_at: videoForm.published_at || new Date().toISOString()
          }
        })
        await MySwal.fire({ icon: 'success', title: 'Updated!', text: 'Video updated successfully!' })
      } else {
        // Add mutation
        await addVideoMutation.mutateAsync({
          video_id: videoForm.video_id,
          title: videoForm.title,
          description: videoForm.description,
          category: videoForm.category,
          is_featured: videoForm.is_featured,
          published_at: videoForm.published_at || new Date().toISOString()
        })
        await MySwal.fire({ icon: 'success', title: 'Created!', text: 'Video added successfully!' })
      }

      setShowVideoModal(false)
      setEditingVideo(null)
      setVideoInputUrl("")
      invalidateAll()
    } catch (err: any) {
      MySwal.fire({ icon: 'error', title: 'Error', text: `Failed to save video: ${err.message}` })
    }
  }

  // Delete YouTube Video
  const handleDeleteVideo = async (id: string) => {
    const result = await MySwal.fire({
      title: 'Delete Video?',
      text: 'Are you sure you want to remove this YouTube video from your website?',
      icon: 'warning',
      showCancelButton: true,
      confirmButtonText: 'Yes, delete it',
      cancelButtonText: 'No, cancel'
    })

    if (!result.isConfirmed) return

    try {
      await deleteVideoMutation.mutateAsync(id)
      await MySwal.fire({ icon: 'success', title: 'Deleted!', text: 'Video has been deleted.' })
      invalidateAll()
    } catch (err: any) {
      MySwal.fire({ icon: 'error', title: 'Error', text: `Failed to delete video: ${err.message}` })
    }
  }

  // Synchronize all videos from YouTube channel
  const handleSyncChannelVideos = async () => {
    const result = await MySwal.fire({
      title: 'Sync YouTube Channel?',
      text: 'This will import all public uploads from your configured channel. Existing videos will be updated.',
      icon: 'info',
      showCancelButton: true,
      confirmButtonText: 'Yes, sync now',
      cancelButtonText: 'Cancel'
    })

    if (!result.isConfirmed) return

    setIsSyncingVideos(true)
    try {
      const res = await fetch('/api/youtube/sync', { method: 'POST' })
      const data = await res.json()

      if (!res.ok) {
        throw new Error(data.error || 'Sync failed')
      }

      await MySwal.fire({
        icon: 'success',
        title: 'Sync Complete!',
        text: data.message || `Successfully synchronized ${data.count} videos!`
      })
      invalidateAll()
    } catch (err: any) {
      MySwal.fire({
        icon: 'error',
        title: 'Sync Failed',
        text: err.message || 'An error occurred during synchronization.'
      })
    } finally {
      setIsSyncingVideos(false)
    }
  }

  // Effect to handle showcase prefilling from submission_id in URL params
  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    const submissionId = params.get("submission_id")
    if (submissionId) {
      const loadSubmission = async () => {
        const { data, error } = await supabase
          .from("exercise_submissions")
          .select(`
            *,
            profiles:student_id ( id, full_name ),
            exercises (
              title,
              lessons (
                courses ( title )
              )
            )
          `)
          .eq("submission_id", submissionId)
          .maybeSingle()

        if (data && !error) {
          const studentProfile = data.profiles || {}
          const exerciseTitle = data.exercises?.title || "Practice Work"
          const courseTitle = data.exercises?.lessons?.courses?.title || ""
          
          let coverUrl = ""
          let galleryUrls: string[] = []
          if (Array.isArray(data.submission_files_json)) {
            const files = data.submission_files_json
            if (files.length > 0) {
              coverUrl = files[0].url || ""
              galleryUrls = files.slice(1).map((f: any) => f.url).filter(Boolean)
            }
          }

          const studentName = studentProfile.full_name || "Student"
          const displayTitle = `${studentName}'s ${exerciseTitle} - ${courseTitle}`
          const computedSlug = displayTitle
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, "-")
            .replace(/(^-|-$)/g, "")

          setStudentWorkForm({
            title: displayTitle,
            slug: computedSlug,
            description: data.instructor_feedback || `Featured student work for the exercise: ${exerciseTitle}.`,
            student_id: studentProfile.id || "",
            student_name: studentName,
            cover_image_url: coverUrl,
            media_urls: galleryUrls.join(", "),
            architecture_field: "Residential",
            software_used: "SketchUp, Photoshop",
            is_published: true
          })
          setEditingStudentWork(null)
          setActiveTab("student-showcase")
          setShowStudentWorkModal(true)
        }
      }
      loadSubmission()
    }
  }, [supabase])

  // Compute chart datasets
  const enrollmentChartData = courses.map(c => {
    const count = enrollments.filter(e => e.course_id === c.course_id || e.course_id === c.id).length
    return {
      name: c.title.split(' ')[0], // Short name like "D5", "Enscape"
      fullName: c.title,
      students: count
    }
  })

  const studentRoleData = [
    { name: 'Students', value: profiles.filter(p => p.role === 'student').length },
    { name: 'Instructors', value: profiles.filter(p => p.role === 'instructor').length },
    { name: 'Admins', value: profiles.filter(p => p.role === 'admin').length }
  ]
  const COLORS = ['#9ACD32', '#8A2BE2', '#FF4500']

  if (loading) {
    return (
      <main className="min-h-screen flex flex-col justify-between animate-pulse" style={{ backgroundColor: '#060010' }}>
        <Navigation />

        {/* Main Panel Content */}
        <div className="flex-grow container mx-auto px-6 py-24 md:py-32 max-w-7xl relative z-10">
          
          {/* Layout Grid */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            
            {/* Sidebar Skeleton */}
            <div className="lg:col-span-3 bg-zinc-950 border border-zinc-850 p-4 sm:p-5 rounded-2xl space-y-3 w-full">
              {[1, 2, 3, 4, 5, 6, 7, 8].map((i) => (
                <div key={i} className="h-10 bg-zinc-900 border border-zinc-850/40 rounded-xl w-full" />
              ))}
            </div>

            {/* Main Tab Board Content Skeleton */}
            <div className="lg:col-span-9 bg-zinc-950 border border-zinc-850 p-6 sm:p-8 rounded-2xl min-h-[500px] space-y-8">
              <div className="h-8 bg-zinc-900 rounded w-48" />
              
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
                {[1, 2, 3, 4, 5, 6].map((i) => (
                  <div key={i} className="bg-zinc-900/40 border border-zinc-850 p-5 rounded-xl space-y-3">
                    <div className="h-3 bg-zinc-805 rounded w-32" />
                    <div className="h-8 bg-zinc-805 rounded w-16" />
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
                <div className="bg-zinc-900/40 border border-zinc-850 p-6 rounded-xl space-y-4">
                  <div className="h-5 bg-zinc-805 rounded w-48" />
                  <div className="h-64 bg-zinc-805 rounded w-full" />
                </div>
                <div className="bg-zinc-900/40 border border-zinc-850 p-6 rounded-xl space-y-4">
                  <div className="h-5 bg-zinc-805 rounded w-48" />
                  <div className="h-64 bg-zinc-805 rounded w-full" />
                </div>
              </div>
            </div>

          </div>
        </div>

        <Footer />
      </main>
    )
  }

  if (!user || profile?.role !== 'admin') {
    return null
  }

  return (
    <main className="min-h-screen flex flex-col justify-between" style={{ backgroundColor: '#060010' }}>
      <Navigation />

      {/* Main Panel Content */}
      <div className="flex-grow container mx-auto px-6 py-24 md:py-32 max-w-7xl relative z-10">
        
        {/* Header Title */}
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center border-b border-zinc-800 pb-8 mb-10 gap-4">
          <div>
            <h1 className="text-4xl font-extrabold text-white flex items-center gap-2">
              LMS Admin Portal
            </h1>
            <p className="text-zinc-400 text-sm mt-1">
              Code-free course creation, student enrollment CRM, and project showcase management.
            </p>
          </div>
          <div className="flex items-center gap-3">
            <div className="text-sm bg-zinc-900 border border-zinc-850 px-4 py-2 rounded-lg text-zinc-300">
              Welcome, <span className="font-semibold text-white">{profile.full_name}</span>
            </div>
            <Button
              onClick={async () => {
                await signOut()
                router.push('/')
              }}
              variant="ghost"
              className="text-red-400 hover:text-red-300 hover:bg-red-950/20 border border-red-950/40 rounded-lg px-4"
            >
              <LogOut className="w-4 h-4 mr-2" />
              Sign Out
            </Button>
          </div>
        </div>

        {/* Dashboard Sidebar + Content Layout */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 relative items-start">
          
          {/* Sidebar Menu */}
          <div className={`${sidebarCollapsed ? 'lg:col-span-1' : 'lg:col-span-3'} lg:sticky lg:top-24 z-20 bg-zinc-900/90 border border-zinc-800 p-4 rounded-2xl space-y-4 backdrop-blur-md self-start transition-all duration-300 shadow-xl`}>
            
            {/* Collapse/Expand Toggle Button */}
            <div className={`flex ${sidebarCollapsed ? 'justify-center' : 'justify-end'} border-b border-zinc-800 pb-2`}>
              <button
                onClick={() => setSidebarCollapsed(!sidebarCollapsed)}
                className="text-zinc-300 hover:text-white p-1 hover:bg-zinc-800/60 rounded-lg transition-colors"
                title={sidebarCollapsed ? "Expand Sidebar" : "Collapse Sidebar"}
              >
                {sidebarCollapsed ? <ChevronRight className="w-5 h-5" /> : <ChevronLeft className="w-5 h-5" />}
              </button>
            </div>

            {/* Group 1: Monitoring */}
            <div>
              {!sidebarCollapsed && (
                <span className="text-[10px] font-bold text-zinc-400 tracking-widest uppercase px-3 block mb-2 transition-opacity duration-300">
                  Monitoring
                </span>
              )}
              <div className="space-y-1">
                <button
                  onClick={() => setActiveTab("overview")}
                  title="Overview"
                  className={`w-full ${sidebarCollapsed ? 'justify-center py-3' : 'px-4 py-2.5 gap-3'} rounded-xl text-sm font-medium flex items-center transition-all duration-300 ${
                    activeTab === "overview" 
                      ? "bg-[#9ACD32] text-black font-bold shadow-lg shadow-[#9ACD32]/10" 
                      : "text-zinc-300 hover:text-white hover:bg-zinc-800/60"
                  }`}
                >
                  <TrendingUp className="w-4 h-4" />
                  {!sidebarCollapsed && <span>Overview</span>}
                </button>
                
                <button
                  onClick={() => setActiveTab("analytics")}
                  title="Syllabus Analytics"
                  className={`w-full ${sidebarCollapsed ? 'justify-center py-3' : 'px-4 py-2.5 gap-3'} rounded-xl text-sm font-medium flex items-center transition-all duration-300 ${
                    activeTab === "analytics" 
                      ? "bg-[#9ACD32] text-black font-bold shadow-lg shadow-[#9ACD32]/10" 
                      : "text-zinc-300 hover:text-white hover:bg-zinc-800/60"
                  }`}
                >
                  <BarChart3 className="w-4 h-4" />
                  {!sidebarCollapsed && <span>Syllabus Analytics</span>}
                </button>

                <button
                  onClick={() => setActiveTab("traffic")}
                  title="Website Traffic"
                  className={`w-full ${sidebarCollapsed ? 'justify-center py-3' : 'px-4 py-2.5 gap-3'} rounded-xl text-sm font-medium flex items-center transition-all duration-300 ${
                    activeTab === "traffic"
                      ? "bg-[#9ACD32] text-black font-bold shadow-lg shadow-[#9ACD32]/10"
                      : "text-zinc-300 hover:text-white hover:bg-zinc-800/60"
                  }`}
                >
                  <Globe className="w-4 h-4" />
                  {!sidebarCollapsed && <span>Website Traffic</span>}
                </button>
              </div>
            </div>

            {/* Group 2: LMS Administration */}
            <div>
              {!sidebarCollapsed && (
                <span className="text-[10px] font-bold text-zinc-400 tracking-widest uppercase px-3 block mb-2 transition-opacity duration-300">
                  LMS Management
                </span>
              )}
              <div className="space-y-1">
                <button
                  onClick={() => setActiveTab("courses")}
                  title="Courses Builder"
                  className={`w-full ${sidebarCollapsed ? 'justify-center py-3' : 'px-4 py-2.5 gap-3'} rounded-xl text-sm font-medium flex items-center transition-all duration-300 ${
                    activeTab === "courses" 
                      ? "bg-[#9ACD32] text-black font-bold shadow-lg shadow-[#9ACD32]/10" 
                      : "text-zinc-300 hover:text-white hover:bg-zinc-800/60"
                  }`}
                >
                  <BookOpen className="w-4 h-4" />
                  {!sidebarCollapsed && <span>Courses Builder</span>}
                </button>

                <button
                  onClick={() => setActiveTab("modules")}
                  title="Modules Manager"
                  className={`w-full ${sidebarCollapsed ? 'justify-center py-3' : 'px-4 py-2.5 gap-3'} rounded-xl text-sm font-medium flex items-center transition-all duration-300 ${
                    activeTab === "modules" 
                      ? "bg-[#9ACD32] text-black font-bold shadow-lg shadow-[#9ACD32]/10" 
                      : "text-zinc-300 hover:text-white hover:bg-zinc-800/60"
                  }`}
                >
                  <Layers className="w-4 h-4" />
                  {!sidebarCollapsed && <span>Modules Manager</span>}
                </button>

                <button
                  onClick={() => setActiveTab("loot")}
                  title="Asset Loot"
                  className={`w-full ${sidebarCollapsed ? 'justify-center py-3' : 'px-4 py-2.5 gap-3'} rounded-xl text-sm font-medium flex items-center transition-all duration-300 ${
                    activeTab === "loot"
                      ? "bg-[#9ACD32] text-black font-bold shadow-lg shadow-[#9ACD32]/10"
                      : "text-zinc-300 hover:text-white hover:bg-zinc-800/60"
                  }`}
                >
                  <Gift className="w-4 h-4" />
                  {!sidebarCollapsed && <span>Asset Loot</span>}
                </button>

                <button
                  onClick={() => setActiveTab("jams")}
                  title="Render Jams"
                  className={`w-full ${sidebarCollapsed ? 'justify-center py-3' : 'px-4 py-2.5 gap-3'} rounded-xl text-sm font-medium flex items-center transition-all duration-300 ${
                    activeTab === "jams"
                      ? "bg-[#9ACD32] text-black font-bold shadow-lg shadow-[#9ACD32]/10"
                      : "text-zinc-300 hover:text-white hover:bg-zinc-800/60"
                  }`}
                >
                  <Trophy className="w-4 h-4" />
                  {!sidebarCollapsed && <span>Render Jams</span>}
                </button>

                <button
                  onClick={() => setActiveTab("submissions")}
                  title="Homework Submissions"
                  className={`w-full ${sidebarCollapsed ? 'justify-center py-3' : 'px-4 py-2.5 gap-3'} rounded-xl text-sm font-medium flex items-center justify-between transition-all duration-300 ${
                    activeTab === "submissions" 
                      ? "bg-[#9ACD32] text-black font-bold shadow-lg shadow-[#9ACD32]/10" 
                      : "text-zinc-300 hover:text-white hover:bg-zinc-800/60"
                  }`}
                >
                  <span className="flex items-center gap-3">
                    <FileText className="w-4 h-4" />
                    {!sidebarCollapsed && <span>Submissions</span>}
                  </span>
                  {!sidebarCollapsed && (
                    <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                      activeTab === "submissions" ? "bg-black/20 text-black" : "bg-zinc-800 text-zinc-300"
                    }`}>
                      {submissions.length}
                    </span>
                  )}
                </button>

                <button
                  onClick={() => setActiveTab("crm")}
                  title="Student CRM"
                  className={`w-full ${sidebarCollapsed ? 'justify-center py-3' : 'px-4 py-2.5 gap-3'} rounded-xl text-sm font-medium flex items-center transition-all duration-300 ${
                    activeTab === "crm" 
                      ? "bg-[#9ACD32] text-black font-bold shadow-lg shadow-[#9ACD32]/10" 
                      : "text-zinc-300 hover:text-white hover:bg-zinc-800/60"
                  }`}
                >
                  <Users className="w-4 h-4" />
                  {!sidebarCollapsed && <span>Student CRM</span>}
                </button>

                <button
                  onClick={() => setActiveTab("projects")}
                  title="Projects Showcase"
                  className={`w-full ${sidebarCollapsed ? 'justify-center py-3' : 'px-4 py-2.5 gap-3'} rounded-xl text-sm font-medium flex items-center transition-all duration-300 ${
                    activeTab === "projects" 
                      ? "bg-[#9ACD32] text-black font-bold shadow-lg shadow-[#9ACD32]/10" 
                      : "text-zinc-300 hover:text-white hover:bg-zinc-800/60"
                  }`}
                >
                  <FolderGit className="w-4 h-4" />
                  {!sidebarCollapsed && <span>Projects Showcase</span>}
                </button>

                <button
                  onClick={() => setActiveTab("student-showcase")}
                  title="Student Showcase"
                  className={`w-full ${sidebarCollapsed ? 'justify-center py-3' : 'px-4 py-2.5 gap-3'} rounded-xl text-sm font-medium flex items-center transition-all duration-300 ${
                    activeTab === "student-showcase" 
                      ? "bg-[#9ACD32] text-black font-bold shadow-lg shadow-[#9ACD32]/10" 
                      : "text-zinc-300 hover:text-white hover:bg-zinc-800/60"
                  }`}
                >
                  <Sparkles className="w-4 h-4" />
                  {!sidebarCollapsed && <span>Student Showcase</span>}
                </button>

                <button
                  onClick={() => setActiveTab("media")}
                  title="YouTube Videos"
                  className={`w-full ${sidebarCollapsed ? 'justify-center py-3' : 'px-4 py-2.5 gap-3'} rounded-xl text-sm font-medium flex items-center transition-all duration-300 ${
                    activeTab === "media" 
                      ? "bg-[#9ACD32] text-black font-bold shadow-lg shadow-[#9ACD32]/10" 
                      : "text-zinc-300 hover:text-white hover:bg-zinc-800/60"
                  }`}
                >
                  <Play className="w-4 h-4 animate-pulse" />
                  {!sidebarCollapsed && <span>YouTube Videos</span>}
                </button>
              </div>
            </div>

            {/* Group 3: Sales & Communications */}
            <div>
              {!sidebarCollapsed && (
                <span className="text-[10px] font-bold text-zinc-400 tracking-widest uppercase px-3 block mb-2 transition-opacity duration-300">
                  Business
                </span>
              )}
              <div className="space-y-1">
                <button
                  onClick={() => setActiveTab("testimonials")}
                  title="Homepage Testimonials"
                  className={`w-full ${sidebarCollapsed ? 'justify-center py-3' : 'px-4 py-2.5 gap-3'} rounded-xl text-sm font-medium flex items-center transition-all duration-300 ${
                    activeTab === "testimonials"
                      ? "bg-[#9ACD32] text-black font-bold shadow-lg shadow-[#9ACD32]/10"
                      : "text-zinc-300 hover:text-white hover:bg-zinc-800/60"
                  }`}
                >
                  <Quote className="w-4 h-4" />
                  {!sidebarCollapsed && <span>Testimonials</span>}
                </button>

                <button
                  onClick={() => setActiveTab("inquiries")}
                  title="Inquiries"
                  className={`w-full ${sidebarCollapsed ? 'justify-center py-3' : 'px-4 py-2.5 gap-3'} rounded-xl text-sm font-medium flex items-center justify-between transition-all duration-300 ${
                    activeTab === "inquiries" 
                      ? "bg-[#9ACD32] text-black font-bold shadow-lg shadow-[#9ACD32]/10" 
                      : "text-zinc-300 hover:text-white hover:bg-zinc-800/60"
                  }`}
                >
                  <span className="flex items-center gap-3">
                    <Globe className="w-4 h-4" />
                    {!sidebarCollapsed && <span>Inquiries</span>}
                  </span>
                  {!sidebarCollapsed && (
                    <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                      activeTab === "inquiries" ? "bg-black/20 text-black" : "bg-zinc-800 text-zinc-300"
                    }`}>
                      {messages.length}
                    </span>
                  )}
                </button>

                <button
                  onClick={() => setActiveTab("users")}
                  title="User Management"
                  className={`w-full ${sidebarCollapsed ? 'justify-center py-3' : 'px-4 py-2.5 gap-3'} rounded-xl text-sm font-medium flex items-center transition-all duration-300 ${
                    activeTab === "users"
                      ? "bg-[#9ACD32] text-black font-bold shadow-lg shadow-[#9ACD32]/10"
                      : "text-zinc-300 hover:text-white hover:bg-zinc-800/60"
                  }`}
                >
                  <Users className="w-4 h-4" />
                  {!sidebarCollapsed && <span>Users</span>}
                </button>

                <button
                  onClick={() => setActiveTab("manual_access")}
                  title="Manual Access Control"
                  className={`w-full ${sidebarCollapsed ? 'justify-center py-3' : 'px-4 py-2.5 gap-3'} rounded-xl text-sm font-medium flex items-center transition-all duration-300 ${
                    activeTab === "manual_access"
                      ? "bg-[#9ACD32] text-black font-bold shadow-lg shadow-[#9ACD32]/10"
                      : "text-zinc-300 hover:text-white hover:bg-zinc-800/60"
                  }`}
                >
                  <Lock className="w-4 h-4" />
                  {!sidebarCollapsed && <span>Manual Access</span>}
                </button>

                <button
                  onClick={() => setActiveTab("payments")}
                  title="Payments & Accounting"
                  className={`w-full ${sidebarCollapsed ? 'justify-center py-3' : 'px-4 py-2.5 gap-3'} rounded-xl text-sm font-medium flex items-center justify-between transition-all duration-300 ${
                    activeTab === "payments"
                      ? "bg-[#9ACD32] text-black font-bold shadow-lg shadow-[#9ACD32]/10"
                      : "text-zinc-300 hover:text-white hover:bg-zinc-800/60"
                  }`}
                >
                  <span className="flex items-center gap-3">
                    <DollarSign className="w-4 h-4" />
                    {!sidebarCollapsed && <span>Accounting</span>}
                  </span>
                  {!sidebarCollapsed && (
                    <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                      activeTab === "payments" ? "bg-black/20 text-black" : "bg-zinc-800 text-zinc-300"
                    }`}>
                      {payments.length}
                    </span>
                  )}
                </button>
              </div>
            </div>
          </div>

          {/* Main Tab Board Content */}
          <div className={`${sidebarCollapsed ? 'lg:col-span-11' : 'lg:col-span-9'} bg-zinc-950 border border-zinc-850 p-6 sm:p-8 rounded-2xl min-h-[500px] transition-all duration-300`}>
            {loadingData ? (
              <div className="animate-pulse space-y-8">
                <div className="h-8 bg-zinc-900 rounded w-48" />
                
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
                  {[1, 2, 3, 4, 5, 6].map((i) => (
                    <div key={i} className="bg-zinc-900/40 border border-zinc-850 p-5 rounded-xl space-y-3">
                      <div className="h-3 bg-zinc-805 rounded w-32" />
                      <div className="h-8 bg-zinc-805 rounded w-16" />
                    </div>
                  ))}
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
                  <div className="bg-zinc-900/40 border border-zinc-850 p-6 rounded-xl space-y-4">
                    <div className="h-5 bg-zinc-805 rounded w-48" />
                    <div className="h-64 bg-zinc-805 rounded w-full" />
                  </div>
                  <div className="bg-zinc-900/40 border border-zinc-850 p-6 rounded-xl space-y-4">
                    <div className="h-5 bg-zinc-805 rounded w-48" />
                    <div className="h-64 bg-zinc-805 rounded w-full" />
                  </div>
                </div>
              </div>
            ) : (
              <>
                {activeTab === "traffic" && <TrafficPanel />}
                {activeTab === "loot" && <LootPanel />}
                {activeTab === "jams" && <JamsPanel />}

                {/* 1. OVERVIEW TAB */}
                {activeTab === "overview" && (
                  <div className="space-y-8">
                    <h2 className="text-2xl font-bold text-white">System Health Overview</h2>
                    
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
                      <div className="bg-zinc-900/40 border border-zinc-850 p-5 rounded-xl">
                        <p className="text-xs text-zinc-400 uppercase tracking-wider font-semibold">Total Registered Users</p>
                        <p className="text-3xl font-bold text-white mt-2">{profiles.length}</p>
                      </div>
                      
                      <div className="bg-zinc-900/40 border border-zinc-850 p-5 rounded-xl">
                        <p className="text-xs text-zinc-400 uppercase tracking-wider font-semibold">Active Courses</p>
                        <p className="text-3xl font-bold text-white mt-2">{courses.length}</p>
                      </div>
                      
                      <div className="bg-zinc-900/40 border border-zinc-850 p-5 rounded-xl">
                        <p className="text-xs text-zinc-400 uppercase tracking-wider font-semibold">Published Projects</p>
                        <p className="text-3xl font-bold text-white mt-2">{projectsCount}</p>
                      </div>
                    </div>

                    {/* Chart Analysis Grid */}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                      {/* BarChart: Course Enrollments */}
                      <div className="bg-zinc-900/20 border border-zinc-850 p-6 rounded-2xl space-y-4">
                        <h3 className="text-sm font-bold text-zinc-400 uppercase tracking-wider">Course Enrollments</h3>
                        <div className="h-64">
                          <ResponsiveContainer width="100%" height="100%">
                            <BarChart data={enrollmentChartData}>
                              <CartesianGrid strokeDasharray="3 3" stroke="#27272a" />
                              <XAxis dataKey="name" stroke="#71717a" fontSize={11} tickLine={false} />
                              <YAxis stroke="#71717a" fontSize={11} tickLine={false} />
                              <Tooltip 
                                contentStyle={{ backgroundColor: '#09090b', borderColor: '#27272a', borderRadius: '12px' }}
                                itemStyle={{ color: '#fff' }}
                              />
                              <Bar dataKey="students" fill="#9ACD32" radius={[4, 4, 0, 0]} />
                            </BarChart>
                          </ResponsiveContainer>
                        </div>
                      </div>

                      {/* PieChart: User Directory breakdown */}
                      <div className="bg-zinc-900/20 border border-zinc-850 p-6 rounded-2xl space-y-4">
                        <h3 className="text-sm font-bold text-zinc-400 uppercase tracking-wider">User Directory Roles</h3>
                        <div className="h-64 flex items-center justify-center">
                          <ResponsiveContainer width="100%" height="100%">
                            <PieChart>
                              <Pie
                                data={studentRoleData}
                                cx="50%"
                                cy="50%"
                                innerRadius={55}
                                outerRadius={75}
                                paddingAngle={5}
                                dataKey="value"
                              >
                                {studentRoleData.map((entry, index) => (
                                  <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                                ))}
                              </Pie>
                              <Tooltip 
                                contentStyle={{ backgroundColor: '#09090b', borderColor: '#27272a', borderRadius: '12px' }}
                              />
                              <Legend formatter={(value) => <span className="text-zinc-400 text-xs font-medium">{value}</span>} />
                            </PieChart>
                          </ResponsiveContainer>
                        </div>
                      </div>
                    </div>

                    <div className="bg-zinc-900/20 border border-zinc-850/60 p-6 rounded-xl space-y-4">
                      <h3 className="text-lg font-bold text-white flex items-center gap-2">
                        <ShieldAlert className="w-5 h-5 text-primary" style={{ color: '#9ACD32' }} />
                        Security RLS Rules Status
                      </h3>
                      <p className="text-sm text-zinc-400">
                        Supabase Row Level Security is currently **Enabled** on all database tables. Guests are restricted to reading published projects and courses. Only accounts containing the `'admin'` profile role can write updates to projects, courses, and lessons.
                      </p>
                    </div>
                  </div>
                )}

                {/* 2. STUDENT CRM TAB */}
                {activeTab === "crm" && (
                  <div className="space-y-6">
                    <div className="flex justify-between items-center">
                      <h2 className="text-2xl font-bold text-white">Student CRM Directory</h2>
                      <span className="text-xs font-semibold bg-zinc-800 text-zinc-300 px-3 py-1 rounded-full">
                        {profiles.length} total profiles
                      </span>
                    </div>

                    {/* Table list */}
                    <div className="overflow-x-auto border border-zinc-850 rounded-xl">
                      <table className="w-full text-left border-collapse text-sm">
                        <thead>
                          <tr className="bg-zinc-900/60 border-b border-zinc-850 text-zinc-400 font-semibold uppercase text-xs">
                            <th className="p-4">Name</th>
                            <th className="p-4">Role</th>
                            <th className="p-4">Status</th>
                            <th className="p-4 text-right">Actions</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-zinc-900">
                          {profiles.map((p) => (
                            <tr key={p.id} className="hover:bg-zinc-900/20 text-zinc-300">
                              <td className="p-4 flex items-center gap-3 font-semibold text-white">
                                {p.avatar_url ? (
                                  <img src={p.avatar_url} alt="" className="w-8 h-8 rounded-full" />
                                ) : (
                                  <div className="w-8 h-8 rounded-full bg-zinc-800 flex items-center justify-center text-xs font-bold">
                                    {p.full_name.charAt(0).toUpperCase()}
                                  </div>
                                )}
                                {p.full_name}
                              </td>
                              <td className="p-4">
                                <span className={`px-2.5 py-0.5 rounded-full text-xs font-semibold border ${
                                  p.role === 'admin' 
                                    ? 'bg-red-950/20 text-red-400 border-red-900/30' 
                                    : p.role === 'instructor' 
                                      ? 'bg-purple-950/20 text-purple-400 border-purple-900/30' 
                                      : 'bg-zinc-850 text-zinc-400 border-zinc-800'
                                }`}>
                                  {p.role}
                                </span>
                              </td>
                              <td className="p-4">
                                <span className={`w-2.5 h-2.5 rounded-full inline-block ${p.is_active ? 'bg-green-500' : 'bg-zinc-600'}`} />
                              </td>
                              <td className="p-4 text-right space-x-2">
                                <Button 
                                  onClick={() => setSelectedStudent(p)}
                                  size="sm" 
                                  variant="outline" 
                                  className="border-zinc-850 text-xs text-zinc-300 hover:text-white"
                                >
                                  View Stats
                                </Button>
                                {p.role !== 'admin' ? (
                                  <Button 
                                    onClick={() => handleUpdateRole(p.id, 'admin')}
                                    size="sm" 
                                    variant="outline" 
                                    className="border-zinc-850 text-xs text-zinc-300 hover:text-white"
                                  >
                                    Promote Admin
                                  </Button>
                                ) : (
                                  <Button 
                                    onClick={() => handleUpdateRole(p.id, 'student')}
                                    size="sm" 
                                    variant="outline" 
                                    className="border-zinc-850 text-xs text-red-400 hover:text-red-300"
                                  >
                                    Demote
                                  </Button>
                                )}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>

                    {/* Student Stats Modal */}
                    {selectedStudent && (() => {
                      const studentEnrollments = enrollments.filter(e => e.student_id === selectedStudent.id)
                      const studentProgress = progressLogs.filter(p => p.student_id === selectedStudent.id)
                      const studentSubmissions = submissions.filter(s => s.student_id === selectedStudent.id)
                      const studentCerts = certificates.filter(c => c.student_id === selectedStudent.id)
                      const totalWatchedSecs = studentProgress.reduce((sum, item) => sum + (item.watched_seconds || 0), 0)
                      const totalWatchedHours = (totalWatchedSecs / 3600).toFixed(1)

                      return (
                        <div className="fixed inset-0 bg-black/80 backdrop-blur-md flex items-center justify-center z-50 p-4">
                          <div className="bg-zinc-900 border border-zinc-800 p-8 rounded-3xl max-w-2xl w-full max-h-[85vh] overflow-y-auto space-y-6 animate-in fade-in zoom-in-95 duration-200 custom-scrollbar text-zinc-300">
                            
                            {/* Modal Header */}
                            <div className="flex justify-between items-start border-b border-zinc-800 pb-4">
                              <div>
                                <h3 className="text-2xl font-bold text-white">{selectedStudent.full_name}</h3>
                                <p className="text-xs text-zinc-500 mt-1">{(selectedStudent as AdminProfileRow).email || "Email hidden"}</p>
                              </div>
                              <span className="text-xs px-2.5 py-0.5 rounded-full font-semibold border bg-zinc-855 text-zinc-400 border-zinc-800 uppercase">
                                {selectedStudent.role}
                              </span>
                            </div>

                            {/* Core stats grid */}
                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                              <div className="bg-zinc-950 p-4 rounded-xl border border-zinc-850">
                                <p className="text-[10px] text-zinc-500 uppercase font-bold">Watch Time</p>
                                <p className="text-xl font-bold text-white mt-1">{totalWatchedHours} Hours</p>
                              </div>
                              <div className="bg-zinc-950 p-4 rounded-xl border border-zinc-850">
                                <p className="text-[10px] text-zinc-500 uppercase font-bold">Enrollments</p>
                                <p className="text-xl font-bold text-white mt-1">{studentEnrollments.length} Courses</p>
                              </div>
                              <div className="bg-zinc-950 p-4 rounded-xl border border-zinc-850">
                                <p className="text-[10px] text-zinc-500 uppercase font-bold">Certificates</p>
                                <p className="text-xl font-bold text-white mt-1">{studentCerts.length} Earned</p>
                              </div>
                            </div>

                            {/* Study progress logs by course */}
                            <div className="space-y-4">
                              <h4 className="font-bold text-white text-sm">Course Enrollment Progress</h4>
                              {studentEnrollments.length === 0 ? (
                                <p className="text-xs text-zinc-500 italic">Not enrolled in any courses yet.</p>
                              ) : (
                                <div className="space-y-3">
                                  {studentEnrollments.map(e => {
                                    const matchingCourse = courses.find(c => c.id === e.course_id || c.course_id === e.course_id)
                                    const courseLessons = lessons.filter(l => l.course_id === e.course_id)
                                    const completedLessons = studentProgress.filter(p => p.course_id === e.course_id && p.is_completed)
                                    const completionPercent = courseLessons.length > 0 
                                      ? Math.round((completedLessons.length / courseLessons.length) * 100)
                                      : 0
                                    
                                    const cert = studentCerts.find(c => c.course_id === e.course_id)

                                    return (
                                      <div key={e.enrollment_id} className="p-4 bg-zinc-950 rounded-xl border border-zinc-850 space-y-3">
                                        <div className="flex justify-between items-center">
                                          <h5 className="text-xs font-bold text-white">{matchingCourse?.title || "Masterclass Course"}</h5>
                                          {cert && (
                                            <span className="text-[9px] uppercase font-bold bg-[#9ACD32]/10 border border-[#9ACD32]/35 text-[#9ACD32] px-2 py-0.5 rounded flex items-center gap-1">
                                              <Award className="w-3 h-3" /> Cert Earned
                                            </span>
                                          )}
                                        </div>
                                        <div className="flex items-center gap-3 text-xs text-zinc-500">
                                          <span>Syllabus: {completedLessons.length} / {courseLessons.length} modules</span>
                                          <span>•</span>
                                          <span>Status: {e.status}</span>
                                        </div>
                                        {/* Progress Bar */}
                                        <div className="flex items-center gap-3">
                                          <div className="flex-grow bg-zinc-900 h-2 rounded-full overflow-hidden">
                                            <div 
                                              className="h-full bg-primary" 
                                              style={{ width: `${completionPercent}%`, backgroundColor: '#9ACD32' }}
                                            />
                                          </div>
                                          <span className="text-[10px] font-bold text-zinc-400">{completionPercent}%</span>
                                        </div>
                                      </div>
                                    )
                                  })}
                                </div>
                              )}
                            </div>

                            {/* Submissions list */}
                            <div className="space-y-4">
                              <h4 className="font-bold text-white text-sm">Graded Submissions</h4>
                              {studentSubmissions.length === 0 ? (
                                <p className="text-xs text-zinc-500 italic">No submissions recorded for exercises.</p>
                              ) : (
                                <div className="space-y-2.5 max-h-[180px] overflow-y-auto pr-1 custom-scrollbar">
                                  {studentSubmissions.map((s: any) => (
                                    <div key={s.submission_id} className="p-3 bg-zinc-950 rounded-xl border border-zinc-850 flex justify-between items-start gap-4">
                                      <div>
                                        <h5 className="text-xs font-semibold text-white">{s.exercises?.title || "Exercise Submission"}</h5>
                                        <p className="text-[10px] text-zinc-500 mt-0.5 italic">"{s.instructor_feedback || "No feedback left yet"}"</p>
                                      </div>
                                      <div className="text-right flex-shrink-0">
                                        <span className="text-xs font-bold text-primary" style={{ color: '#9ACD32' }}>{s.score}%</span>
                                        <p className="text-[9px] text-zinc-500 mt-0.5">{s.status}</p>
                                      </div>
                                    </div>
                                  ))}
                                </div>
                              )}
                            </div>

                            {/* Modal Close Button */}
                            <div className="pt-2 border-t border-zinc-800 flex justify-end">
                              <Button 
                                onClick={() => setSelectedStudent(null)} 
                                className="bg-primary text-black font-semibold px-6" 
                                style={{ backgroundColor: '#9ACD32', color: '#000' }}
                              >
                                Close Detail Log
                              </Button>
                            </div>

                          </div>
                        </div>
                      )
                    })()}
                  </div>
                )}

                {activeTab === "manual_access" && (
                  <div className="space-y-8">
                    <div>
                      <h2 className="text-2xl font-bold text-white">Manual Access Control</h2>
                      <p className="text-xs text-zinc-500 mt-1">
                        Grant or revoke course access manually by student email. If the email doesn't have an account yet, they will automatically be enrolled when they sign up.
                      </p>
                    </div>

                    {/* Grant access form */}
                    <div className="bg-zinc-900/20 border border-zinc-850 p-6 rounded-2xl space-y-4">
                      <h3 className="text-sm font-bold text-white uppercase tracking-wider">Grant Course Access</h3>
                      <form onSubmit={handleSaveManualAccess} className="grid grid-cols-1 md:grid-cols-3 gap-4 items-end">
                        <div className="space-y-1.5">
                          <label className="text-xs text-zinc-400 font-semibold">Student Email</label>
                          <input
                            type="email"
                            required
                            placeholder="student@example.com"
                            value={manualAccessEmail}
                            onChange={(e) => setManualAccessEmail(e.target.value)}
                            className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-4 py-2.5 text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-zinc-700"
                          />
                        </div>

                        <div className="space-y-1.5">
                          <label className="text-xs text-zinc-400 font-semibold">Select Course</label>
                          <select
                            required
                            value={manualAccessCourseId}
                            onChange={(e) => setManualAccessCourseId(e.target.value)}
                            className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-4 py-2.5 text-xs text-zinc-400 focus:outline-none focus:border-zinc-700"
                          >
                            <option value="">-- Choose Course --</option>
                            {courses.map((course) => (
                              <option key={course.course_id} value={course.course_id}>
                                {course.title}
                              </option>
                            ))}
                          </select>
                        </div>

                        <Button
                          type="submit"
                          disabled={isSavingManualAccess}
                          className="bg-primary text-black font-semibold h-10 rounded-xl transition-all flex items-center justify-center gap-1.5"
                          style={{ backgroundColor: '#9ACD32', color: '#000' }}
                        >
                          {isSavingManualAccess ? (
                            <Loader2 className="w-4 h-4 animate-spin" />
                          ) : (
                            <Plus className="w-4 h-4" />
                          )}
                          {isSavingManualAccess ? "Processing..." : "Grant Access"}
                        </Button>
                      </form>
                    </div>

                    {/* Pending/Completed manual enrollments list */}
                    <div className="space-y-4">
                      <h3 className="text-sm font-bold text-white uppercase tracking-wider">Granted Manual Access Logs</h3>
                      
                      {pendingEnrollments.length === 0 ? (
                        <div className="p-8 text-center bg-zinc-900/10 border border-zinc-850 rounded-2xl text-zinc-500 text-xs italic">
                          No manual course access records found.
                        </div>
                      ) : (
                        <div className="rounded-2xl border border-zinc-850 overflow-hidden divide-y divide-zinc-850">
                          {pendingEnrollments.map((record) => {
                            const course = courses.find((c) => c.course_id === record.course_id);
                            const courseTitle = course ? course.title : "Unknown Course";
                            
                            return (
                              <div key={record.id} className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 bg-zinc-900/20 hover:bg-zinc-900/40 transition-colors">
                                <div className="space-y-1">
                                  <div className="flex items-center gap-2 flex-wrap">
                                    <span className="text-sm font-semibold text-white">{record.email}</span>
                                    <span className={`text-[9px] uppercase font-bold tracking-wider px-2 py-0.5 rounded-full ${
                                      record.status === 'completed' 
                                        ? "bg-green-950/40 text-green-400 border border-green-900/30" 
                                        : "bg-yellow-950/40 text-yellow-400 border border-yellow-900/30"
                                    }`}>
                                      {record.status}
                                    </span>
                                    {record.payment_method && (
                                      <span className="text-[9px] uppercase font-bold tracking-wider px-2 py-0.5 rounded-full bg-blue-950/40 text-blue-400 border border-blue-900/30">
                                        {record.payment_method}
                                      </span>
                                    )}
                                    {record.amount && (
                                      <span className="text-[10px] font-mono font-bold text-primary" style={{ color: "#9ACD32" }}>
                                        ${parseFloat(record.amount).toFixed(2)}
                                      </span>
                                    )}
                                  </div>
                                  <p className="text-xs text-zinc-500">
                                    Course: <span className="text-zinc-300 font-medium">{courseTitle}</span>
                                  </p>
                                  {record.transaction_reference && (
                                    <p className="text-[11px] font-mono text-zinc-400">
                                      Ref / Tx: <span className="text-zinc-200">{record.transaction_reference}</span>
                                    </p>
                                  )}
                                  {record.proof_url && (
                                    <p className="text-[11px] text-zinc-400">
                                      Receipt:{" "}
                                      <a
                                        href={record.proof_url}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="text-primary hover:underline font-medium inline-flex items-center gap-0.5"
                                        style={{ color: "#9ACD32" }}
                                      >
                                        View Uploaded Proof ↗
                                      </a>
                                    </p>
                                  )}
                                  <p className="text-[10px] text-zinc-600">
                                    Logged: {new Date(record.created_at).toLocaleString()}
                                  </p>
                                </div>

                                <div className="flex items-center gap-2 self-end sm:self-center">
                                  {record.status === 'pending' && (
                                    <Button
                                      onClick={() => handleApproveManualAccess(record.id)}
                                      className="bg-green-600 hover:bg-green-500 text-white px-3 py-1.5 h-auto text-xs font-semibold rounded-lg flex items-center gap-1"
                                    >
                                      <Check className="w-3.5 h-3.5" />
                                      Approve
                                    </Button>
                                  )}
                                  <Button
                                    variant="ghost"
                                    onClick={() => handleDeleteManualAccess(record.id, record.email, record.course_id)}
                                    className="text-red-400 hover:text-red-300 hover:bg-red-950/20 px-3 py-1.5 h-auto text-xs font-semibold rounded-lg flex items-center gap-1"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                    Revoke
                                  </Button>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {/* 3. COURSES BUILDER TAB */}
                {activeTab === "users" && (
                  <div className="space-y-6">
                    <div>
                      <h2 className="text-2xl font-bold text-white">User Management</h2>
                      <p className="text-xs text-zinc-500 mt-1">
                        {profiles.length} registered profiles. Changing a role takes effect on their next page load.
                      </p>
                    </div>

                    <div className="rounded-2xl border border-zinc-850 overflow-hidden divide-y divide-zinc-850">
                      {profiles.map((p) => (
                        <div key={p.id} className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 bg-zinc-900/20 hover:bg-zinc-900/40 transition-colors">
                          <div className="flex items-center gap-3 min-w-0">
                            <div className="w-9 h-9 rounded-full overflow-hidden bg-zinc-950 border border-zinc-800 flex items-center justify-center shrink-0">
                              {p.avatar_url ? (
                                <img src={p.avatar_url} alt="" className="w-full h-full object-cover" />
                              ) : (
                                <span className="text-xs font-bold text-zinc-500">{(p.full_name || "?").charAt(0).toUpperCase()}</span>
                              )}
                            </div>
                            <div className="min-w-0">
                              <h4 className="text-sm font-semibold text-white truncate">{p.full_name || "Unnamed user"}</h4>
                              <p className="text-[11px] text-zinc-500 truncate">{(p as any).email || p.id}</p>
                            </div>
                          </div>

                          <select
                            value={p.role}
                            onChange={(e) => handleUpdateRole(p.id, e.target.value as 'student' | 'instructor' | 'admin')}
                            disabled={p.id === user?.id}
                            className={`bg-zinc-950 border rounded-lg px-3 py-1.5 text-xs font-semibold focus:outline-none shrink-0 ${
                              p.role === "admin"
                                ? "border-red-900/50 text-red-400"
                                : p.role === "instructor"
                                  ? "border-blue-900/50 text-blue-400"
                                  : "border-zinc-800 text-zinc-400"
                            } ${p.id === user?.id ? "opacity-50 cursor-not-allowed" : ""}`}
                          >
                            <option value="student">student</option>
                            <option value="instructor">instructor</option>
                            <option value="admin">admin</option>
                          </select>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {activeTab === "courses" && (
                  <div className="space-y-6">
                    <div className="flex justify-between items-center">
                      <h2 className="text-2xl font-bold text-white">Course Curriculum Builder</h2>
                      <Button 
                        onClick={() => router.push("/admin/courses/new")}
                        className="bg-[#9ACD32] hover:bg-[#8fbc2f] text-black font-bold flex items-center gap-1.5 shadow-md transition-colors" 
                      >
                        <Plus className="w-4 h-4 text-black" />
                        Create Course
                      </Button>
                    </div>

                    <div className="grid grid-cols-1 gap-4">
                      {courses.map((course) => (
                        <div key={course.course_id || course.id} className="p-4 bg-zinc-900/80 border border-zinc-800 rounded-xl flex items-center justify-between hover:border-zinc-700 transition-all shadow-sm">
                          <div className="flex items-center gap-4">
                             <img 
                              src={getMediaUrl(course.thumbnail_url || course.image || "/placeholder.svg")} 
                              onError={(e) => {
                                e.currentTarget.src = "/placeholder.svg"
                              }}
                              alt="" 
                              className="w-16 h-10 object-cover rounded border border-zinc-800" 
                            />
                            <div>
                              <h4 className="font-bold text-white text-base">{course.title}</h4>
                              <p className="text-xs text-zinc-300 mt-0.5 font-medium">
                                {course.lessons || 0} lessons • {course.duration || "Self-Paced"} • {course.level || course.difficulty || "Intermediate"}
                              </p>
                            </div>
                          </div>
                          <div className="flex items-center gap-2">
                            <Button 
                              onClick={() => {
                                setActiveSyllabusCourse(course)
                                setShowSyllabusModal(true)
                              }}
                              size="sm" 
                              className="bg-zinc-800 hover:bg-zinc-700 text-zinc-100 hover:text-white font-semibold text-xs border border-zinc-700 px-3.5 py-2 rounded-xl transition-all shadow-sm"
                            >
                              Manage Syllabus
                            </Button>
                            <Link 
                              href={`/admin/courses/${course.course_id || course.id}/edit`}
                              prefetch={true}
                              className="bg-zinc-800/80 hover:bg-zinc-700 text-zinc-200 hover:text-white border border-zinc-700 p-2.5 rounded-xl transition-all shadow-sm inline-flex items-center justify-center cursor-pointer"
                              title="Edit Course"
                            >
                              <Edit3 className="w-4 h-4 text-zinc-200" />
                            </Link>
                            <Button 
                              onClick={() => handleDeleteCourse(course.course_id || course.id)}
                              size="sm" 
                              className="bg-red-950/40 hover:bg-red-900/60 text-red-400 hover:text-red-200 border border-red-900/50 p-2.5 rounded-xl transition-all shadow-sm"
                              title="Delete Course"
                            >
                              <Trash2 className="w-4 h-4 text-red-400" />
                            </Button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* 3.5 MODULES MANAGER TAB */}
                {activeTab === "modules" && (
                  <div className="space-y-6">
                    {/* Header & Course Selector Bar */}
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-zinc-850 pb-5">
                      <div>
                        <h2 className="text-2xl font-bold text-white flex items-center gap-2">
                          <Layers className="w-6 h-6 text-[#9ACD32]" />
                          Course Modules Manager
                        </h2>
                        <p className="text-xs text-zinc-400 mt-1">
                          Manage course modules, order indexes, cover thumbnails, and lesson assignments.
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-3">
                        <div className="flex items-center gap-2 bg-zinc-900 border border-zinc-800 rounded-xl px-3 py-1.5">
                          <span className="text-xs font-semibold text-zinc-400">Course:</span>
                          <select
                            value={selectedModuleCourseId}
                            onChange={(e) => {
                              setSelectedModuleCourseId(e.target.value)
                              loadModulesForSelectedCourse(e.target.value)
                            }}
                            className="bg-transparent text-xs font-bold text-white focus:outline-none cursor-pointer"
                          >
                            {courses.map((c) => (
                              <option key={c.course_id || c.id} value={c.course_id || c.id} className="bg-zinc-900 text-white">
                                {c.title}
                              </option>
                            ))}
                          </select>
                        </div>

                        <Button
                          onClick={() => {
                            const activeC = courses.find((c) => (c.course_id || c.id) === selectedModuleCourseId) || courses[0]
                            if (activeC) {
                              setActiveSyllabusCourse(activeC)
                              handleOpenCreateModule()
                            }
                          }}
                          className="bg-[#9ACD32] hover:bg-[#8ab82b] text-black font-semibold text-xs py-2.5 rounded-xl flex items-center gap-1.5"
                        >
                          <Plus className="w-4 h-4" />
                          Create New Module
                        </Button>
                      </div>
                    </div>

                    {/* Stats & Info banner */}
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
                      <div className="bg-zinc-900/40 border border-zinc-850 p-4 rounded-xl">
                        <p className="text-[10px] text-zinc-400 uppercase font-bold tracking-wider">Total Modules</p>
                        <p className="text-2xl font-bold text-white mt-1">{modulesTabModules.length}</p>
                      </div>
                      <div className="bg-zinc-900/40 border border-zinc-850 p-4 rounded-xl">
                        <p className="text-[10px] text-zinc-400 uppercase font-bold tracking-wider">Syllabus Lessons</p>
                        <p className="text-2xl font-bold text-white mt-1">{modulesTabLessons.length}</p>
                      </div>
                      <div className="col-span-2 sm:col-span-1 bg-zinc-900/40 border border-zinc-850 p-4 rounded-xl flex items-center justify-between">
                        <div>
                          <p className="text-[10px] text-zinc-400 uppercase font-bold tracking-wider">Selected Course</p>
                          <p className="text-sm font-bold text-[#9ACD32] truncate mt-1">
                            {courses.find((c) => (c.course_id || c.id) === selectedModuleCourseId)?.title || "Select Course"}
                          </p>
                        </div>
                      </div>
                    </div>

                    {/* Modules List Grid */}
                    {loadingModulesTab ? (
                      <div className="flex items-center justify-center py-16 gap-3 text-zinc-400 text-xs">
                        <Loader2 className="w-6 h-6 animate-spin text-[#9ACD32]" />
                        <span>Loading modules data...</span>
                      </div>
                    ) : modulesTabModules.length === 0 ? (
                      <div className="text-center py-16 bg-zinc-900/20 border border-zinc-850 rounded-2xl space-y-3">
                        <Layers className="w-10 h-10 text-zinc-600 mx-auto opacity-50" />
                        <h3 className="text-sm font-bold text-white">No Modules Created Yet</h3>
                        <p className="text-xs text-zinc-400 max-w-sm mx-auto">
                          Click "Create New Module" above to organize lessons for this masterclass into structured module sections.
                        </p>
                      </div>
                    ) : (
                      <div className="space-y-4">
                        {modulesTabModules.map((mod, idx) => {
                          const assignedLessons = (mod.lessons && mod.lessons.length > 0)
                            ? mod.lessons
                            : modulesTabLessons.filter((l) => l.module_id === mod.module_id)

                          return (
                            <div
                              key={mod.module_id || idx}
                              className="bg-zinc-900/30 border border-zinc-850/90 rounded-2xl p-5 space-y-4 hover:border-zinc-750 transition-colors"
                            >
                              <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                                <div className="flex items-start sm:items-center gap-4 min-w-0">
                                  {/* Module Cover Image */}
                                  <div className="w-20 h-14 rounded-xl overflow-hidden bg-black border border-zinc-800 shrink-0 relative">
                                    <img
                                      src={getMediaUrl(mod.cover_image_url || mod.cover_image || "/placeholder.svg")}
                                      onError={(e) => { e.currentTarget.src = "/placeholder.svg" }}
                                      alt=""
                                      className="w-full h-full object-cover"
                                    />
                                    <span className="absolute bottom-1 right-1 text-[9px] font-mono font-bold px-1 bg-black/80 rounded text-zinc-300">
                                      #{mod.order_index || idx + 1}
                                    </span>
                                  </div>

                                  <div className="min-w-0">
                                    <div className="flex items-center gap-2 mb-1">
                                      <span className="text-[10px] uppercase font-bold tracking-wider px-2 py-0.5 rounded bg-[#9ACD32]/10 text-[#9ACD32] border border-[#9ACD32]/20">
                                        Module {String(mod.order_index || idx + 1).padStart(2, '0')}
                                      </span>
                                      <span className="text-[10px] text-zinc-500 font-mono">
                                        {assignedLessons.length} Lessons Assigned
                                      </span>
                                    </div>
                                    <h3 className="text-base font-bold text-white truncate">{mod.title}</h3>
                                    {mod.description && (
                                      <p className="text-xs text-zinc-400 line-clamp-1 mt-0.5">{mod.description}</p>
                                    )}
                                  </div>
                                </div>

                                <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
                                  <Button
                                    onClick={() => handleOpenAssignLessons(mod)}
                                    size="sm"
                                    variant="outline"
                                    className="border-zinc-800 text-xs text-zinc-300 hover:text-white"
                                  >
                                    Assign Lessons ({assignedLessons.length})
                                  </Button>

                                  <Button
                                    onClick={() => handleOpenEditModule(mod)}
                                    size="sm"
                                    variant="ghost"
                                    className="hover:bg-zinc-800 text-zinc-300"
                                  >
                                    <Edit3 className="w-4 h-4" />
                                  </Button>

                                  <Button
                                    onClick={async () => {
                                      await handleDeleteModule(mod.module_id)
                                      loadModulesForSelectedCourse(selectedModuleCourseId)
                                    }}
                                    size="sm"
                                    variant="ghost"
                                    className="hover:bg-red-950/20 text-red-400 hover:text-red-300"
                                  >
                                    <Trash2 className="w-4 h-4" />
                                  </Button>
                                </div>
                              </div>

                              {/* Lessons inside module */}
                              <div className="pt-3 border-t border-zinc-850/60 space-y-2">
                                <div className="flex items-center justify-between text-xs font-semibold text-zinc-400 mb-1">
                                  <span>Assigned Lessons List</span>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      if (selectedModuleCourseId) {
                                        router.push(`/admin/courses/${encodeURIComponent(selectedModuleCourseId)}/lessons/new`)
                                      }
                                    }}
                                    className="text-[11px] text-[#9ACD32] hover:underline flex items-center gap-1"
                                  >
                                    <Plus className="w-3 h-3" /> Add Lesson
                                  </button>
                                </div>

                                {assignedLessons.length === 0 ? (
                                  <p className="text-[11px] text-zinc-500 italic py-1">
                                    No lessons assigned to this module yet. Click "Assign Lessons" to select lessons.
                                  </p>
                                ) : (
                                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                    {assignedLessons.map((les: any, lIdx: number) => (
                                      <div
                                        key={les.lesson_id || lIdx}
                                        className="p-2.5 bg-zinc-950/70 border border-zinc-850 rounded-xl flex items-center justify-between text-xs group hover:border-zinc-700 transition-colors"
                                      >
                                        <div className="flex items-center gap-2.5 min-w-0">
                                          <span className="w-5 h-5 rounded-full bg-zinc-850 text-zinc-400 flex items-center justify-center text-[10px] font-mono shrink-0 font-bold">
                                            {les.order_index || lIdx + 1}
                                          </span>
                                          <span className="text-zinc-200 font-medium truncate">{les.title}</span>
                                        </div>

                                        <div className="flex items-center gap-1.5 shrink-0 ml-2">
                                          {les.is_preview && (
                                            <span className="text-[9px] uppercase font-bold px-1.5 py-0.2 rounded bg-blue-500/10 text-blue-400 border border-blue-500/20">
                                              Preview
                                            </span>
                                          )}
                                          <button
                                            type="button"
                                            onClick={() => {
                                              if (selectedModuleCourseId && les.lesson_id) {
                                                router.push(`/admin/courses/${encodeURIComponent(selectedModuleCourseId)}/lessons/${encodeURIComponent(les.lesson_id)}/edit`)
                                              }
                                            }}
                                            className="text-zinc-400 hover:text-white p-1 rounded"
                                          >
                                            <Edit3 className="w-3.5 h-3.5" />
                                          </button>
                                          <button
                                            type="button"
                                            onClick={async () => {
                                              await handleDeleteLesson(les.lesson_id)
                                              loadModulesForSelectedCourse(selectedModuleCourseId)
                                            }}
                                            className="text-zinc-400 hover:text-red-400 p-1 rounded"
                                          >
                                            <Trash2 className="w-3.5 h-3.5" />
                                          </button>
                                        </div>
                                      </div>
                                    ))}
                                  </div>
                                )}
                              </div>
                            </div>
                          )
                        })}
                      </div>
                    )}
                  </div>
                )}

                {/* 4. PROJECTS SHOWCASE TAB */}
                {activeTab === "projects" && (() => {
                  const hasActiveProjectFilters =
                    projectSearchInput.trim() !== "" ||
                    projectCategoryFilter !== "All" ||
                    projectSourceFilter !== "all"
                  const startIdx = totalFilteredProjects === 0 ? 0 : (safeProjectPage - 1) * projectPageSize + 1
                  const endIdx = Math.min(safeProjectPage * projectPageSize, totalFilteredProjects)
                  const visiblePages = getVisiblePageNumbers(safeProjectPage, totalProjectPages)

                  return (
                    <div className="space-y-6">
                      <div className="flex flex-wrap justify-between items-center gap-3">
                        <div>
                          <h2 className="text-2xl font-bold text-white">Project Showcase CMS</h2>
                          <p className="text-zinc-400 text-sm mt-1">
                            {totalFilteredProjects > 0
                              ? `Showing ${startIdx}–${endIdx} of ${totalFilteredProjects} project${totalFilteredProjects === 1 ? '' : 's'}`
                              : "Manage portfolio projects and Behance imports."}
                          </p>
                        </div>
                        <div className="flex flex-wrap items-center gap-3">
                          <Button
                            onClick={handleSyncBehanceProjects}
                            disabled={isSyncingBehance}
                            className="bg-zinc-800 hover:bg-zinc-700 text-white font-semibold flex items-center gap-1.5 border border-zinc-850"
                          >
                            <RefreshCw className={`w-4 h-4 ${isSyncingBehance ? 'animate-spin' : ''}`} />
                            {isSyncingBehance ? "Syncing..." : "Sync Behance"}
                          </Button>
                          <Button
                            onClick={() => setShowBehanceImportModal(true)}
                            className="bg-zinc-900 hover:bg-zinc-800 text-zinc-200 font-semibold flex items-center gap-1.5 border border-zinc-800"
                          >
                            <Upload className="w-4 h-4" />
                            Import URLs
                          </Button>
                          <Button 
                            onClick={() => {
                              setEditingProject(null)
                              setProjectForm({
                                title: "",
                                slug: "",
                                description: "",
                                image: "",
                                category: "Interior",
                                software: "SketchUp, D5 Render, Photoshop",
                                is_featured: false,
                                year: new Date().getFullYear().toString(),
                                location: "Phnom Penh, Cambodia",
                                price: "$20,000",
                                client: "",
                                scope: "Interior & Exterior Visualization",
                                features: "",
                                challenges: "",
                                solutions: "",
                                behance_url: ""
                              })
                              setShowProjectModal(true)
                            }}
                            className="bg-primary hover:bg-primary/90 text-primary-foreground font-semibold flex items-center gap-1.5" 
                            style={{ backgroundColor: '#9ACD32', color: '#000' }}
                          >
                            <Plus className="w-4 h-4" />
                            Create Project
                          </Button>
                        </div>
                      </div>

                      {/* Search, Filter & Page Size Bar */}
                      <div className="flex flex-col lg:flex-row gap-3 items-stretch lg:items-center justify-between bg-zinc-900/20 border border-zinc-850 p-4 rounded-2xl">
                        <div className="relative flex-1 min-w-[200px]">
                          <span className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-zinc-500">
                            <Search className="w-4 h-4 text-zinc-500" />
                          </span>
                          <input
                            type="text"
                            placeholder="Search by title, slug, or location..."
                            value={projectSearchInput}
                            onChange={(e) => {
                              setProjectSearchInput(e.target.value)
                              setProjectPage(1)
                            }}
                            className="w-full bg-zinc-900/40 border border-zinc-800 rounded-xl pl-9 pr-9 py-2 text-sm text-white focus:outline-none focus:border-zinc-700 placeholder:text-zinc-500"
                          />
                          {projectSearchInput && (
                            <button
                              type="button"
                              onClick={() => {
                                setProjectSearchInput("")
                                setDebouncedProjectSearch("")
                                setProjectPage(1)
                              }}
                              className="absolute inset-y-0 right-0 pr-3 flex items-center text-zinc-500 hover:text-white"
                              aria-label="Clear search"
                            >
                              <X className="w-4 h-4" />
                            </button>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-2.5">
                          <select
                            aria-label="Filter by category"
                            value={projectCategoryFilter}
                            onChange={(e) => {
                              setProjectCategoryFilter(e.target.value)
                              setProjectPage(1)
                            }}
                            className="bg-zinc-900/60 border border-zinc-800 rounded-xl px-3 py-2 text-xs font-medium text-white focus:outline-none focus:border-zinc-700"
                          >
                            {ADMIN_PROJECT_CATEGORIES.map((cat) => (
                              <option key={cat} value={cat}>
                                {cat === "All" ? "All Categories" : cat}
                              </option>
                            ))}
                          </select>

                          <div className="flex items-center bg-zinc-900/60 border border-zinc-800 rounded-xl p-1 gap-1">
                            {(
                              [
                                { id: "all", label: "All" },
                                { id: "behance", label: "Behance" },
                                { id: "manual", label: "Manual" },
                              ] as const
                            ).map((src) => (
                              <button
                                key={src.id}
                                type="button"
                                onClick={() => {
                                  setProjectSourceFilter(src.id)
                                  setProjectPage(1)
                                }}
                                className={`px-2.5 py-1 rounded-lg text-xs font-medium transition-colors ${
                                  projectSourceFilter === src.id
                                    ? "bg-[#9ACD32] text-black font-semibold"
                                    : "text-zinc-400 hover:text-white"
                                }`}
                              >
                                {src.label}
                              </button>
                            ))}
                          </div>

                          <select
                            aria-label="Projects per page"
                            value={projectPageSize}
                            onChange={(e) => {
                              setProjectPageSize(Number(e.target.value))
                              setProjectPage(1)
                            }}
                            className="bg-zinc-900/60 border border-zinc-800 rounded-xl px-3 py-2 text-xs font-medium text-white focus:outline-none focus:border-zinc-700"
                          >
                            {ADMIN_PROJECTS_PAGE_SIZES.map((size) => (
                              <option key={size} value={size}>
                                {size} / page
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>

                      {/* List State: Initial Skeleton, Error, Empty, or Paginated Rows */}
                      {projectsPageQuery.isLoading ? (
                        <div className="grid grid-cols-1 gap-4 animate-pulse">
                          {[1, 2, 3, 4, 5].map((n) => (
                            <div
                              key={n}
                              className="p-4 bg-zinc-900/40 border border-zinc-850 rounded-xl flex items-center justify-between"
                            >
                              <div className="flex items-center gap-4">
                                <div className="w-16 h-10 bg-zinc-800 rounded" />
                                <div className="space-y-2">
                                  <div className="h-4 w-44 bg-zinc-800 rounded" />
                                  <div className="h-3 w-32 bg-zinc-850 rounded" />
                                </div>
                              </div>
                              <div className="h-8 w-16 bg-zinc-800 rounded" />
                            </div>
                          ))}
                        </div>
                      ) : projectsPageQuery.isError ? (
                        <div className="p-6 bg-red-950/20 border border-red-900/40 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                          <div className="flex items-center gap-3 text-red-300 text-sm">
                            <AlertTriangle className="w-5 h-5 shrink-0" />
                            <span>Failed to load projects. Please check your connection and try again.</span>
                          </div>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => projectsPageQuery.refetch()}
                            className="border-red-800 text-red-200 hover:bg-red-950/40 shrink-0"
                          >
                            Retry
                          </Button>
                        </div>
                      ) : paginatedProjects.length === 0 ? (
                        <div className="p-10 bg-zinc-900/20 border border-zinc-850 rounded-2xl text-center space-y-3">
                          <p className="text-zinc-300 font-medium">
                            {hasActiveProjectFilters
                              ? "No projects match your current search or filters."
                              : "No projects found yet. Create a project or sync from Behance."}
                          </p>
                          {hasActiveProjectFilters && (
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => {
                                setProjectSearchInput("")
                                setDebouncedProjectSearch("")
                                setProjectCategoryFilter("All")
                                setProjectSourceFilter("all")
                                setProjectPage(1)
                              }}
                              className="border-zinc-800 text-zinc-300 hover:bg-zinc-900"
                            >
                              Clear Filters
                            </Button>
                          )}
                        </div>
                      ) : (
                        <div
                          className={`grid grid-cols-1 gap-4 transition-opacity duration-150 ${
                            projectsPageQuery.isFetching ? "opacity-60" : "opacity-100"
                          }`}
                        >
                          {paginatedProjects.map((project) => {
                            const rowId = project.project_id || project.id
                            const isOpeningEdit = loadingEditProjectId === rowId
                            return (
                              <div key={rowId} className="p-4 bg-zinc-900/40 border border-zinc-850 rounded-xl flex items-center justify-between hover:border-zinc-800 transition-colors">
                                <div className="flex items-center gap-4 min-w-0">
                                  <img 
                                    src={getMediaUrl(project.cover_image_url || project.image || "/placeholder.svg")} 
                                    loading="lazy"
                                    decoding="async"
                                    width={64}
                                    height={40}
                                    onError={(e) => {
                                      e.currentTarget.src = "/placeholder.svg"
                                    }}
                                    alt="" 
                                    className="w-16 h-10 object-cover rounded shrink-0 bg-zinc-950" 
                                  />
                                  <div className="min-w-0">
                                    <div className="flex items-center gap-2 flex-wrap">
                                      <h4 className="font-bold text-white truncate">{project.title}</h4>
                                      {project.is_featured && (
                                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-semibold uppercase tracking-wider bg-amber-500/15 text-amber-300 border border-amber-500/30">
                                          <Star className="w-2.5 h-2.5 fill-amber-300" />
                                          Featured
                                        </span>
                                      )}
                                      {(project.behance_url || project.behance_id) && (
                                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-semibold uppercase tracking-wider bg-blue-500/15 text-blue-300 border border-blue-500/30">
                                          Behance
                                          {project.behance_url && (
                                            <a
                                              href={project.behance_url}
                                              target="_blank"
                                              rel="noopener noreferrer"
                                              className="hover:text-white inline-flex items-center"
                                              title="Open on Behance"
                                            >
                                              <ExternalLink className="w-2.5 h-2.5" />
                                            </a>
                                          )}
                                        </span>
                                      )}
                                    </div>
                                    <p className="text-xs text-zinc-400 mt-0.5 truncate">
                                      {project.category} • {project.location || "Online"} • {project.year || "2026"}
                                    </p>
                                  </div>
                                </div>
                                <div className="flex items-center gap-2 shrink-0">
                                  <Button 
                                    onClick={() => handleOpenEditProject(project)}
                                    disabled={isOpeningEdit}
                                    size="sm" 
                                    variant="ghost" 
                                    className="hover:bg-zinc-800 text-zinc-300"
                                  >
                                    {isOpeningEdit ? (
                                      <Loader2 className="w-4 h-4 animate-spin" />
                                    ) : (
                                      <Edit3 className="w-4 h-4" />
                                    )}
                                  </Button>
                                  <Button 
                                    onClick={() => { if (project.project_id) handleDeleteProject(project.project_id) }}
                                    size="sm" 
                                    variant="ghost" 
                                    className="hover:bg-red-950/20 text-red-400 hover:text-red-400"
                                  >
                                    <Trash2 className="w-4 h-4" />
                                  </Button>
                                </div>
                              </div>
                            )
                          })}
                        </div>
                      )}

                      {/* Pagination Controls */}
                      {totalProjectPages > 1 && (
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2 border-t border-zinc-900">
                          <p className="text-xs text-zinc-500">
                            Showing {startIdx}–{endIdx} of {totalFilteredProjects} projects (Page {safeProjectPage} of {totalProjectPages})
                          </p>
                          <div className="flex items-center flex-wrap gap-1.5">
                            <Button
                              disabled={safeProjectPage <= 1 || projectsPageQuery.isFetching}
                              onClick={() => setProjectPage((p) => Math.max(1, p - 1))}
                              size="sm"
                              variant="outline"
                              className="border-zinc-800 text-xs hover:bg-zinc-900 text-zinc-300"
                            >
                              <ChevronLeft className="w-4 h-4" /> Previous
                            </Button>

                            {visiblePages.map((entry, idx) =>
                              entry === "ellipsis" ? (
                                <span
                                  key={`ellipsis-${idx}`}
                                  className="px-2 text-xs text-zinc-500 select-none"
                                >
                                  ...
                                </span>
                              ) : (
                                <Button
                                  key={entry}
                                  disabled={projectsPageQuery.isFetching}
                                  onClick={() => setProjectPage(entry)}
                                  size="sm"
                                  variant={entry === safeProjectPage ? "default" : "outline"}
                                  className={
                                    entry === safeProjectPage
                                      ? "text-xs font-bold text-black hover:opacity-90"
                                      : "border-zinc-800 text-xs hover:bg-zinc-900 text-zinc-300"
                                  }
                                  style={
                                    entry === safeProjectPage
                                      ? { backgroundColor: '#9ACD32', color: '#000' }
                                      : undefined
                                  }
                                >
                                  {entry}
                                </Button>
                              )
                            )}

                            <Button
                              disabled={safeProjectPage >= totalProjectPages || projectsPageQuery.isFetching}
                              onClick={() => setProjectPage((p) => Math.min(totalProjectPages, p + 1))}
                              size="sm"
                              variant="outline"
                              className="border-zinc-800 text-xs hover:bg-zinc-900 text-zinc-300"
                            >
                              Next <ChevronRight className="w-4 h-4" />
                            </Button>
                          </div>
                        </div>
                      )}
                    </div>
                  )
                })()}

                {/* STUDENT WORK SHOWCASE TAB */}
                {activeTab === "student-showcase" && (
                  <div className="space-y-6">
                    <div className="flex justify-between items-center">
                      <div>
                        <h2 className="text-2xl font-bold text-white">Student Work Showcase CMS</h2>
                        <p className="text-zinc-400 text-sm mt-1">
                          Manage student assignment works featured in the public gallery. Students can rate these works.
                        </p>
                      </div>
                      <Button 
                        onClick={() => {
                          setEditingStudentWork(null)
                          setStudentWorkForm({
                            title: "",
                            slug: "",
                            description: "",
                            student_id: "",
                            student_name: "",
                            cover_image_url: "",
                            media_urls: "",
                            architecture_field: "Residential",
                            software_used: "SketchUp, Photoshop",
                            is_published: true
                          })
                          setShowStudentWorkModal(true)
                        }}
                        className="bg-primary hover:bg-primary/90 text-primary-foreground font-semibold flex items-center gap-1.5" 
                        style={{ backgroundColor: '#9ACD32', color: '#000' }}
                      >
                        <Plus className="w-4 h-4" />
                        Create Showcase Post
                      </Button>
                    </div>

                    <div className="grid grid-cols-1 gap-4">
                      {studentWork.length === 0 ? (
                        <div className="text-center py-12 bg-zinc-900/20 border border-zinc-850 rounded-2xl text-zinc-400">
                          No student showcase posts found. Click &quot;Create Showcase Post&quot; to publish one!
                        </div>
                      ) : (
                        studentWork.map((post) => (
                          <div key={post.id} className="p-4 bg-zinc-900/40 border border-zinc-850 rounded-2xl flex items-center justify-between hover:border-zinc-800 transition-colors">
                            <div className="flex items-center gap-4">
                              <img 
                                src={getMediaUrl(post.cover_image_url || "/placeholder.svg")} 
                                onError={(e) => {
                                  e.currentTarget.src = "/placeholder.svg"
                                }}
                                alt="" 
                                className="w-16 h-10 object-cover rounded bg-zinc-950" 
                              />
                              <div>
                                <h4 className="font-bold text-white">{post.title}</h4>
                                <p className="text-xs text-zinc-400 mt-0.5">
                                  Student: <strong className="text-white">{post.student_name}</strong> • Field: {post.architecture_field || "N/A"} • Rating: {post.average_rating ? `${post.average_rating} ★ (${post.ratings_count})` : "No ratings yet"}
                                </p>
                                <p className="text-[10px] text-zinc-500 mt-0.5">
                                  Software: {post.software_used} • Status: {post.is_published ? <span className="text-green-400">Published</span> : <span className="text-yellow-400">Draft</span>}
                                </p>
                              </div>
                            </div>
                            <div className="flex items-center gap-2">
                              <Button 
                                onClick={() => {
                                  setEditingStudentWork(post)
                                  setStudentWorkForm({
                                    title: post.title,
                                    slug: post.slug || "",
                                    description: post.description || "",
                                    student_id: post.student_id || "",
                                    student_name: post.student_name || "",
                                    cover_image_url: post.cover_image_url || "",
                                    media_urls: Array.isArray(post.media_urls) ? post.media_urls.join(", ") : "",
                                    architecture_field: post.architecture_field || "Residential",
                                    software_used: post.software_used || "SketchUp, Photoshop",
                                    is_published: !!post.is_published
                                  })
                                  setShowStudentWorkModal(true)
                                }}
                                size="sm" 
                                variant="ghost" 
                                className="hover:bg-zinc-800 text-zinc-300"
                              >
                                <Edit3 className="w-4 h-4" />
                              </Button>
                              <Button 
                                onClick={() => handleDeleteStudentWork(post.id)}
                                size="sm" 
                                variant="ghost" 
                                className="hover:bg-red-950/20 text-red-400 hover:text-red-300"
                              >
                                <Trash2 className="w-4 h-4" />
                              </Button>
                            </div>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                )}

                {/* YOUTUBE VIDEOS CMS TAB */}
                {activeTab === "media" && (
                  <div className="space-y-6">
                    <div className="flex justify-between items-center">
                      <div>
                        <h2 className="text-2xl font-bold text-white">YouTube Videos CMS</h2>
                        <p className="text-zinc-400 text-sm mt-1">
                          Manage your channel's YouTube videos shown on the public Media page.
                        </p>
                      </div>
                      <div className="flex items-center gap-3">
                        <Button
                          onClick={handleSyncChannelVideos}
                          disabled={isSyncingVideos}
                          className="bg-zinc-800 hover:bg-zinc-700 text-white font-semibold flex items-center gap-1.5 border border-zinc-850"
                        >
                          <Play className={`w-4 h-4 ${isSyncingVideos ? 'animate-spin' : ''}`} />
                          {isSyncingVideos ? "Syncing..." : "Sync Channel"}
                        </Button>
                        <Button 
                          onClick={() => {
                            setEditingVideo(null)
                            setVideoInputUrl("")
                            setVideoForm({
                              video_id: "",
                              title: "",
                              description: "",
                              category: "Photoshop",
                              is_featured: false,
                              published_at: new Date().toISOString()
                            })
                            setShowVideoModal(true)
                          }}
                          className="bg-primary hover:bg-primary/90 text-primary-foreground font-semibold flex items-center gap-1.5" 
                          style={{ backgroundColor: '#9ACD32', color: '#000' }}
                        >
                          <Plus className="w-4 h-4" />
                          Add YouTube Video
                        </Button>
                      </div>
                    </div>

                    {/* Filter & Search */}
                    <div className="flex flex-col sm:flex-row gap-4 items-center justify-between bg-zinc-900/20 border border-zinc-850 p-4 rounded-2xl">
                      <div className="relative w-full sm:max-w-xs">
                        <span className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-zinc-500">
                          <Play className="w-3 h-3 text-zinc-500" />
                        </span>
                        <input
                          type="text"
                          placeholder="Search videos..."
                          value={videoSearchQuery}
                          onChange={(e) => setVideoSearchQuery(e.target.value)}
                          className="w-full bg-zinc-900/40 border border-zinc-800 rounded-xl pl-9 pr-4 py-2 text-sm text-white focus:outline-none focus:border-zinc-700 placeholder:text-zinc-500"
                        />
                      </div>
                      <div className="flex gap-2 w-full sm:w-auto overflow-x-auto pb-1 sm:pb-0">
                        {["All", "Photoshop", "D5 Render", "Lumion", "Enscape", "Portfolio Tips", "Other"].map((cat) => (
                          <button
                            key={cat}
                            onClick={() => setVideoCategoryFilter(cat)}
                            className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all shrink-0 ${
                              videoCategoryFilter === cat
                                ? "bg-[#9ACD32] text-black font-semibold"
                                : "bg-zinc-900/60 text-zinc-400 hover:text-white"
                            }`}
                          >
                            {cat}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="grid grid-cols-1 gap-4">
                      {youtubeVideos.length === 0 ? (
                        <div className="text-center py-12 bg-zinc-900/20 border border-zinc-850 rounded-2xl text-zinc-400">
                          No YouTube videos found. Click &quot;Add YouTube Video&quot; to publish your first one!
                        </div>
                      ) : (
                        (() => {
                          const filtered = youtubeVideos.filter((v) => {
                            const matchesSearch = v.title.toLowerCase().includes(videoSearchQuery.toLowerCase()) || 
                              (v.description || '').toLowerCase().includes(videoSearchQuery.toLowerCase())
                            const matchesCat = videoCategoryFilter === "All" || v.category === videoCategoryFilter
                            return matchesSearch && matchesCat
                          })

                          if (filtered.length === 0) {
                            return (
                              <div className="text-center py-12 bg-zinc-900/20 border border-zinc-850 rounded-2xl text-zinc-400">
                                No videos match your selected category or search filters.
                              </div>
                            )
                          }

                          return filtered.map((video) => (
                            <div key={video.id} className="p-4 bg-zinc-900/40 border border-zinc-850 rounded-2xl flex items-center justify-between hover:border-zinc-800 transition-colors">
                              <div className="flex items-center gap-4">
                                <div className="relative w-16 h-10 object-cover rounded overflow-hidden bg-zinc-950 flex-shrink-0">
                                  <img 
                                    src={`https://img.youtube.com/vi/${video.video_id}/hqdefault.jpg`} 
                                    alt="" 
                                    className="w-full h-full object-cover" 
                                  />
                                  <div className="absolute inset-0 bg-black/40 flex items-center justify-center">
                                    <Play className="w-3 h-3 text-white fill-white" />
                                  </div>
                                </div>
                                <div>
                                  <div className="flex items-center gap-2">
                                    <h4 className="font-bold text-white line-clamp-1">{video.title}</h4>
                                    {video.is_featured && (
                                      <span className="text-[9px] bg-yellow-500/20 text-yellow-500 font-semibold px-1.5 py-0.5 rounded border border-yellow-500/30">
                                        Featured
                                      </span>
                                    )}
                                  </div>
                                  <p className="text-xs text-zinc-400 mt-0.5">
                                    Category: <strong className="text-zinc-300">{video.category}</strong> • ID: <code className="text-zinc-500 bg-zinc-950 px-1 py-0.5 rounded text-[10px]">{video.video_id}</code>
                                  </p>
                                  <p className="text-[10px] text-zinc-500 mt-0.5">
                                    Published: {new Date(video.published_at).toLocaleDateString()}
                                  </p>
                                </div>
                              </div>
                              <div className="flex items-center gap-2">
                                <Button 
                                  onClick={() => {
                                    setEditingVideo(video)
                                    setVideoInputUrl(`https://www.youtube.com/watch?v=${video.video_id}`)
                                    setVideoForm({
                                      video_id: video.video_id,
                                      title: video.title,
                                      description: video.description || "",
                                      category: video.category || "Photoshop",
                                      is_featured: !!video.is_featured,
                                      published_at: video.published_at || new Date().toISOString()
                                    })
                                    setShowVideoModal(true)
                                  }}
                                  size="sm" 
                                  variant="ghost" 
                                  className="hover:bg-zinc-800 text-zinc-300"
                                >
                                  <Edit3 className="w-4 h-4" />
                                </Button>
                                <Button 
                                  onClick={() => handleDeleteVideo(video.id)}
                                  size="sm" 
                                  variant="ghost" 
                                  className="hover:bg-red-950/20 text-red-400 hover:text-red-350"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </Button>
                              </div>
                            </div>
                          ))
                        })()
                      )}
                    </div>
                  </div>
                )}

                {/* 4.5. SUBMISSIONS TAB */}
                {activeTab === "submissions" && (
                  <div className="space-y-6">
                    <div>
                      <h2 className="text-2xl font-bold text-white">Student Homework Submissions</h2>
                      <p className="text-zinc-400 text-sm mt-1">Review student render workspace uploads, allocate scores, and submit comments. Open a submission for full context, attempt history, and grading.</p>
                    </div>

                    <div className="flex flex-col sm:flex-row gap-3 sm:items-center justify-between">
                      <div className="flex items-center gap-2">
                        {[
                          { key: "pending", label: "Pending review" },
                          { key: "graded", label: "Graded" },
                          { key: "all", label: "All" }
                        ].map(chip => (
                          <button
                            key={chip.key}
                            onClick={() => setSubmissionFilter(chip.key as typeof submissionFilter)}
                            className={`px-3.5 py-1.5 rounded-full text-xs font-semibold border transition-colors ${
                              submissionFilter === chip.key
                                ? "bg-[#9ACD32] text-black border-[#9ACD32]"
                                : "border-zinc-800 text-zinc-400 hover:text-white hover:border-zinc-700"
                            }`}
                          >
                            {chip.label}
                          </button>
                        ))}
                      </div>
                      <input
                        type="text"
                        value={submissionSearch}
                        onChange={(e) => setSubmissionSearch(e.target.value)}
                        placeholder="Search student name..."
                        className="w-full sm:w-64 bg-zinc-950 border border-zinc-800 rounded-lg px-3.5 py-2 text-xs text-white focus:outline-none focus:border-zinc-700"
                      />
                    </div>

                    {submissions.length === 0 ? (
                      <div className="text-center py-12 border border-dashed border-zinc-850 rounded-xl text-zinc-400">
                        No submissions recorded yet.
                      </div>
                    ) : filteredSubmissions.length === 0 ? (
                      <div className="text-center py-12 border border-dashed border-zinc-850 rounded-xl text-zinc-400">
                        No submissions match this filter.
                      </div>
                    ) : (
                      <div className="space-y-4">
                        {filteredSubmissions.map((sub: any) => {
                          const files = Array.isArray(sub.submission_files_json) ? sub.submission_files_json : []
                          const fileObj = files[0] || {}

                          return (
                            <div key={sub.submission_id} className="bg-zinc-900/30 border border-zinc-850 p-5 rounded-xl space-y-4">
                              <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
                                <div className="flex items-center gap-3 min-w-0">
                                  <div className="w-10 h-10 rounded-full bg-zinc-800 border border-zinc-700 flex items-center justify-center font-bold text-zinc-300 shrink-0">
                                    {sub.profiles?.full_name?.charAt(0).toUpperCase() || "S"}
                                  </div>
                                  <div className="min-w-0">
                                    <h4 className="text-sm font-semibold text-white truncate">{sub.profiles?.full_name || "Unknown Student"}</h4>
                                    <p className="text-xs text-zinc-500">{new Date(sub.submitted_at).toLocaleDateString()}</p>
                                  </div>
                                </div>
                                <span className={`px-2.5 py-1 text-xs font-semibold rounded-full uppercase border ${
                                  sub.status === 'graded'
                                    ? 'bg-green-950/20 text-green-400 border-green-900/30'
                                    : 'bg-yellow-950/20 text-yellow-400 border-yellow-900/30'
                                }`}>
                                  {sub.status}
                                </span>
                              </div>

                              <div className="bg-zinc-950/50 border border-zinc-850/60 p-4 rounded-lg space-y-2">
                                <p className="text-xs text-zinc-400 font-semibold uppercase tracking-wider">Exercise requirement:</p>
                                <h3 className="text-sm text-white font-bold">{sub.exercises?.title || "Practice Task"}</h3>
                                <div className="pt-2">
                                  <p className="text-xs text-zinc-400 font-semibold uppercase tracking-wider">Submitted Link:</p>
                                  {fileObj.url && /^https?:\/\//i.test(String(fileObj.url)) ? (
                                    <a href={String(fileObj.url)} target="_blank" rel="noopener noreferrer" className="text-xs text-primary hover:underline break-all mt-1 inline-block" style={{ color: '#9ACD32' }}>
                                      {fileObj.url}
                                    </a>
                                  ) : (
                                    <span className="text-xs text-zinc-300 break-all mt-1 inline-block">{fileObj.url || "No link provided"}</span>
                                  )}
                                </div>
                                {fileObj.notes && (
                                  <div className="pt-1">
                                    <p className="text-xs text-zinc-400 font-semibold uppercase tracking-wider">Notes:</p>
                                    <p className="text-xs text-zinc-300 italic mt-1 bg-zinc-900/20 p-2.5 rounded border border-zinc-850/40">{fileObj.notes}</p>
                                  </div>
                                )}
                                {files.length > 1 && (
                                  <p className="text-[10px] text-zinc-500 pt-1">+{files.length - 1} more file(s) - open details to view all.</p>
                                )}
                              </div>

                              <div className="flex items-center justify-between gap-3">
                                <Link href={`/admin/submissions/${sub.submission_id}`}>
                                  <Button variant="outline" size="sm" className="border-[#9ACD32]/40 text-[#9ACD32] hover:bg-[#9ACD32]/10 rounded-lg text-xs font-semibold">
                                    Open details
                                    <ChevronRight className="w-3.5 h-3.5 ml-1" />
                                  </Button>
                                </Link>

                              {/* Grading inputs */}
                              {sub.status !== 'graded' ? (
                                <form onSubmit={(e) => {
                                  e.preventDefault()
                                  const form = e.currentTarget
                                  const score = parseInt((form.elements.namedItem('score') as HTMLInputElement).value)
                                  const feedback = (form.elements.namedItem('feedback') as HTMLTextAreaElement).value
                                  handleGradeSubmission(sub.submission_id, score, feedback)
                                }} className="border-t border-zinc-850/60 pt-4 space-y-3">
                                  <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                                    <div className="sm:col-span-1">
                                      <label className="text-[10px] uppercase font-bold text-zinc-500">Score (/100)</label>
                                      <input 
                                        type="number" 
                                        name="score"
                                        min={0}
                                        max={100}
                                        required
                                        className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-3 py-2 text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-primary/80" 
                                      />
                                    </div>
                                    <div className="sm:col-span-3">
                                      <label className="text-[10px] uppercase font-bold text-zinc-500">Instructor Feedback</label>
                                      <input 
                                        type="text" 
                                        name="feedback"
                                        placeholder="Add constructive comments..."
                                        className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-3 py-2 text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-primary/80" 
                                      />
                                    </div>
                                  </div>
                                  <Button type="submit" size="sm" className="bg-primary text-black font-semibold" style={{ backgroundColor: '#9ACD32', color: '#000' }}>
                                    Submit Grade
                                  </Button>
                                </form>
                              ) : (
                                <div className="border-t border-zinc-850/60 pt-4 grid grid-cols-1 sm:grid-cols-4 gap-3 text-xs bg-green-950/5 p-3 rounded-lg border border-green-900/10">
                                  <div className="sm:col-span-1">
                                    <p className="font-bold text-zinc-500 uppercase text-[10px]">Score Awarded</p>
                                    <p className="text-lg font-bold text-primary mt-0.5" style={{ color: '#9ACD32' }}>{sub.score} / 100</p>
                                  </div>
                                  <div className="sm:col-span-3">
                                    <p className="font-bold text-zinc-500 uppercase text-[10px]">Feedback Comments</p>
                                    <p className="text-zinc-300 mt-1 italic">"{sub.instructor_feedback || "None"}"</p>
                                  </div>
                                </div>
                              )}
                              </div>

                            </div>
                          )
                        })}
                      </div>
                    )}
                  </div>
                )}

                {/* 5. INQUIRIES / CONTACT MESSAGES TAB */}
                {activeTab === "inquiries" && (
                  <div className="space-y-6">
                    <div className="flex justify-between items-center">
                      <h2 className="text-2xl font-bold text-white">Client Inquiry Inbox</h2>
                      <span className="text-xs font-semibold bg-zinc-800 text-zinc-300 px-3 py-1 rounded-full">
                        {messages.length} messages
                      </span>
                    </div>

                    {messages.length === 0 ? (
                      <div className="text-center py-12 border border-dashed border-zinc-850 rounded-xl text-zinc-400">
                        No contact inquiries found in the database.
                      </div>
                    ) : (
                      <div className="space-y-4">
                        {messages.map((msg) => (
                          <div
                            key={msg.id}
                            className="bg-zinc-900/40 border border-zinc-850 p-5 rounded-xl space-y-3"
                          >
                            <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-2">
                              <div>
                                <h4 className="font-bold text-white text-base">{msg.name}</h4>
                                <p className="text-xs text-zinc-400 mt-0.5">
                                  {msg.email} {msg.company ? `• ${msg.company}` : ''}
                                </p>
                              </div>
                              <span className="text-xs text-zinc-500">
                                {msg.created_at ? new Date(msg.created_at).toLocaleString() : ''}
                              </span>
                            </div>
                            <div className="text-sm text-zinc-300 bg-zinc-950 p-4 rounded-lg border border-zinc-900/60 leading-relaxed whitespace-pre-line">
                              {msg.message}
                            </div>
                            <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-zinc-850/60">
                              <a
                                href={buildInquiryMailto(msg)}
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#9ACD32] text-black font-semibold text-xs hover:bg-[#8bb82d] transition-all shadow-sm"
                                title="Open in your default email client"
                              >
                                <Mail className="w-3.5 h-3.5" />
                                Reply by Email
                              </a>

                              <a
                                href={buildGmailWebUrl(msg)}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-zinc-800 text-zinc-200 font-medium text-xs hover:bg-zinc-700 hover:text-white transition-all border border-zinc-700/60"
                                title="Compose response directly in Gmail Web"
                              >
                                <ExternalLink className="w-3.5 h-3.5" />
                                Open in Gmail
                              </a>

                              <button
                                type="button"
                                onClick={() => handleCopyEmail(msg.id, msg.email)}
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-zinc-900/80 border border-zinc-800 text-zinc-300 font-medium text-xs hover:bg-zinc-800 hover:text-white transition-all"
                                title="Copy client email address to clipboard"
                              >
                                {copiedEmailId === msg.id ? (
                                  <>
                                    <Check className="w-3.5 h-3.5 text-[#9ACD32]" />
                                    <span className="text-[#9ACD32] font-semibold">Copied!</span>
                                  </>
                                ) : (
                                  <>
                                    <Copy className="w-3.5 h-3.5" />
                                    Copy Email
                                  </>
                                )}
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {/* 6. SYLLABUS ANALYTICS TAB */}
                {activeTab === "analytics" && (
                  <div className="space-y-8">
                    <div>
                      <h2 className="text-2xl font-bold text-white">Syllabus Completion & Watch Analytics</h2>
                      <p className="text-zinc-400 text-sm mt-1">
                        Track student engagement metrics, video lesson completion rates, and average play times across your visual curriculum.
                      </p>
                    </div>

                    <div className="space-y-8">
                      {courses.map((course) => {
                        const courseLessons = lessons.filter(l => l.course_id === course.course_id || l.course_id === course.id)
                        const courseEnrollments = enrollments.filter(e => e.course_id === course.course_id || e.course_id === course.id)
                        const chartData = courseLessons.map((l, idx) => {
                          const targetLessonId = l.lesson_id || l.id
                          const progressForLesson = progressLogs.filter(p => p.lesson_id === targetLessonId)
                          const startedCount = progressForLesson.filter(p => (p.watched_seconds || 0) > 0 || p.is_completed).length
                          const completedCount = progressForLesson.filter(p => p.is_completed).length
                          return {
                            name: `L${idx + 1}`,
                            title: l.title,
                            Started: startedCount,
                            Completed: completedCount
                          }
                        })

                        return (
                          <div key={course.course_id || course.id} className="bg-zinc-900/30 border border-zinc-850 p-6 rounded-2xl space-y-4">
                            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-zinc-850 pb-3">
                              <h3 className="text-lg font-bold text-white">{course.title}</h3>
                              <div className="flex items-center gap-2.5">
                                <span className="text-xs text-zinc-400 font-semibold bg-zinc-950/60 px-3 py-1 rounded-full border border-zinc-850">
                                  {courseEnrollments.length} Active Students
                                </span>
                                {courseLessons.length > 0 && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      const header = "Index,Lesson Title,Started Students,Completed Students,Completion Rate %,Avg Watch Minutes\n"
                                      const rows = courseLessons.map((l, index) => {
                                        const targetLessonId = l.lesson_id || l.id
                                        const pLogs = progressLogs.filter(p => p.lesson_id === targetLessonId)
                                        const started = pLogs.filter(p => (p.watched_seconds || 0) > 0 || p.is_completed).length
                                        const completed = pLogs.filter(p => p.is_completed).length
                                        const rate = started > 0 ? Math.round((completed / started) * 100) : 0
                                        const totalSecs = pLogs.reduce((sum, p) => sum + (p.watched_seconds || 0), 0)
                                        const avgMins = pLogs.length > 0 ? (totalSecs / pLogs.length / 60).toFixed(1) : "0"
                                        return `"${index + 1}","${(l.title || '').replace(/"/g, '""')}",${started},${completed},${rate},${avgMins}`
                                      }).join("\n")
                                      const blob = new Blob([header + rows], { type: "text/csv;charset=utf-8;" })
                                      const url = URL.createObjectURL(blob)
                                      const a = document.createElement("a")
                                      a.href = url
                                      a.download = `${(course.title || 'Course').replace(/[^a-zA-Z0-9_-]/g, '_')}_Syllabus_Analytics.csv`
                                      a.click()
                                      URL.revokeObjectURL(url)
                                    }}
                                    className="text-[11px] text-[#9ACD32] hover:text-black hover:bg-[#9ACD32] border border-[#9ACD32]/40 px-2.5 py-1 rounded-lg transition-colors font-semibold"
                                  >
                                    Export CSV
                                  </button>
                                )}
                              </div>
                            </div>

                            {courseLessons.length === 0 ? (
                              <p className="text-xs text-zinc-500 italic">No lessons registered in this course curriculum.</p>
                            ) : (
                              <div className="space-y-6">
                                <div className="h-44 bg-zinc-950/20 border border-zinc-900 p-4 rounded-xl">
                                  <ResponsiveContainer width="100%" height="100%">
                                    <AreaChart data={chartData}>
                                      <defs>
                                        <linearGradient id={`colorStarted-${course.course_id || course.id}`} x1="0" y1="0" x2="0" y2="1">
                                          <stop offset="5%" stopColor="#9ACD32" stopOpacity={0.2}/>
                                          <stop offset="95%" stopColor="#9ACD32" stopOpacity={0}/>
                                        </linearGradient>
                                        <linearGradient id={`colorCompleted-${course.course_id || course.id}`} x1="0" y1="0" x2="0" y2="1">
                                          <stop offset="5%" stopColor="#8A2BE2" stopOpacity={0.2}/>
                                          <stop offset="95%" stopColor="#8A2BE2" stopOpacity={0}/>
                                        </linearGradient>
                                      </defs>
                                      <CartesianGrid strokeDasharray="3 3" stroke="#1f1f23" />
                                      <XAxis dataKey="name" stroke="#52525b" fontSize={10} tickLine={false} />
                                      <YAxis stroke="#52525b" fontSize={10} tickLine={false} />
                                      <Tooltip 
                                        contentStyle={{ backgroundColor: '#09090b', borderColor: '#27272a', borderRadius: '8px' }}
                                        labelStyle={{ color: '#71717a', fontSize: '10px' }}
                                        itemStyle={{ fontSize: '11px' }}
                                      />
                                      <Legend formatter={(value) => <span className="text-zinc-400 text-[10px] font-semibold">{value}</span>} />
                                      <Area type="monotone" dataKey="Started" stroke="#9ACD32" strokeWidth={1.5} fillOpacity={1} fill={`url(#colorStarted-${course.course_id || course.id})`} />
                                      <Area type="monotone" dataKey="Completed" stroke="#8A2BE2" strokeWidth={1.5} fillOpacity={1} fill={`url(#colorCompleted-${course.course_id || course.id})`} />
                                    </AreaChart>
                                  </ResponsiveContainer>
                                </div>

                                <div className="overflow-x-auto">
                                <table className="w-full text-left text-xs border-collapse">
                                  <thead>
                                    <tr className="border-b border-zinc-850 text-zinc-500 uppercase tracking-wider font-bold">
                                      <th className="pb-3 w-[40%]">Lesson Module</th>
                                      <th className="pb-3 text-center">Started</th>
                                      <th className="pb-3 text-center">Completed</th>
                                      <th className="pb-3 text-center">Completion Rate</th>
                                      <th className="pb-3 text-right">Avg Watch Time</th>
                                    </tr>
                                  </thead>
                                  <tbody className="divide-y divide-zinc-900/40 text-zinc-300">
                                    {courseLessons.map((l, index) => {
                                      const targetLessonId = l.lesson_id || l.id
                                      const progressForLesson = progressLogs.filter(p => p.lesson_id === targetLessonId)
                                      const startedCount = progressForLesson.filter(p => (p.watched_seconds || 0) > 0 || p.is_completed).length
                                      const completedCount = progressForLesson.filter(p => p.is_completed).length
                                      
                                      const completionRate = startedCount > 0 
                                        ? Math.round((completedCount / startedCount) * 100) 
                                        : 0

                                      const totalSeconds = progressForLesson.reduce((sum, p) => sum + (p.watched_seconds || 0), 0)
                                      const avgSeconds = progressForLesson.length > 0 ? totalSeconds / progressForLesson.length : 0
                                      const avgMins = (avgSeconds / 60).toFixed(1)

                                      return (
                                        <tr key={l.lesson_id} className="hover:bg-zinc-900/20">
                                          <td className="py-3 font-semibold text-white">
                                            {index + 1}. {l.title}
                                          </td>
                                          <td className="py-3 text-center font-semibold text-zinc-400">{startedCount}</td>
                                          <td className="py-3 text-center font-semibold text-zinc-400">{completedCount}</td>
                                          <td className="py-3">
                                            <div className="flex items-center gap-2 max-w-[120px] mx-auto">
                                              <div className="flex-grow bg-zinc-900 h-1.5 rounded-full overflow-hidden">
                                                <div 
                                                  className="h-full bg-primary" 
                                                  style={{ width: `${completionRate}%`, backgroundColor: '#9ACD32' }}
                                                />
                                              </div>
                                              <span className="font-bold text-[10px] text-zinc-400 w-8 text-right">{completionRate}%</span>
                                            </div>
                                          </td>
                                          <td className="py-3 text-right text-zinc-400 font-mono">
                                            {avgSeconds > 0 ? `${avgMins} mins` : '-'}
                                          </td>
                                        </tr>
                                      )
                                    })}
                                  </tbody>
                                </table>
                                </div>
                              </div>
                            )}
                          </div>
                        )
                      })}
                    </div>
                  </div>
                )}

                {/* 7. SUBSCRIPTION PLANS TAB */}
                {activeTab === "plans" && (
                  <div className="space-y-6">
                    <div className="flex justify-between items-center">
                      <div>
                        <h2 className="text-2xl font-bold text-white">Subscription Plans & Pricing CMS</h2>
                        <p className="text-zinc-400 text-sm mt-1">
                          Control client access tiers, adjust USD prices, and customize plan features displayed on your paywall.
                        </p>
                      </div>
                      <Button
                        onClick={() => {
                          setPlanForm({
                            name: "",
                            code: "",
                            price: "19.99",
                            interval: "monthly",
                            is_active: true
                          })
                          setShowPlanModal(true)
                        }}
                        className="bg-primary hover:bg-primary/90 text-black font-semibold flex items-center gap-1.5"
                        style={{ backgroundColor: '#9ACD32', color: '#000' }}
                      >
                        <Plus className="w-4 h-4" /> Create Plan
                      </Button>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                      {plans.map((plan) => (
                        <div key={plan.plan_id} className="bg-zinc-900/40 border border-zinc-850 p-6 rounded-2xl flex flex-col justify-between space-y-4 hover:border-zinc-800 transition-colors">
                          <div className="space-y-3">
                            <div className="flex justify-between items-start">
                              <h3 className="text-lg font-bold text-white uppercase tracking-wider">{plan.name}</h3>
                              <div className="flex items-center gap-1.5 shrink-0">
                                <span className="text-xs px-2.5 py-0.5 rounded-full font-bold bg-[#9ACD32]/10 border border-[#9ACD32]/35 text-[#9ACD32] whitespace-nowrap">
                                  Tier {plan.plan_id}
                                </span>
                                <Button
                                  onClick={() => handleDeletePlan(plan.plan_id)}
                                  size="sm"
                                  variant="ghost"
                                  className="text-red-400 hover:text-red-300 hover:bg-red-950/20 p-1 h-7 w-7"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </Button>
                              </div>
                            </div>
                            <div className="flex items-baseline gap-1 text-white">
                              <span className="text-3xl font-extrabold tracking-tight">
                                ${plan.price_usd % 1 === 0 ? plan.price_usd : parseFloat(plan.price_usd.toString()).toFixed(2)}
                              </span>
                              <span className="text-xs font-normal text-zinc-500">
                                / {plan.billing_interval === 'monthly' ? 'month' : plan.billing_interval === 'yearly' ? 'year' : 'one-time'}
                              </span>
                            </div>
                            <p className="text-xs text-zinc-400 leading-relaxed bg-zinc-950 p-3 rounded-lg border border-zinc-900">
                              {plan.plan_code === "FREE" 
                                ? "Explore starter workflows." 
                                : plan.plan_code === "STUDENT_PRO" 
                                  ? "Complete rendering foundations." 
                                  : plan.plan_code === "MENTORSHIP"
                                    ? "Direct mentorship and project review."
                                    : "Access to courses corresponding to this pricing level."}
                            </p>
                          </div>

                          <Button
                            onClick={() => {
                              setSelectedPlan(plan)
                              setEditPlanName(plan.name || "")
                              setEditPlanCode(plan.plan_code || "")
                              setEditPlanPrice((plan.price_usd || 0).toString())
                              setEditPlanInterval(plan.billing_interval || "monthly")
                              setEditPlanActive(plan.is_active !== false)
                            }}
                            className="bg-primary hover:bg-primary/90 text-black font-semibold w-full mt-2"
                            style={{ backgroundColor: '#9ACD32', color: '#000' }}
                          >
                            Edit Pricing & Details
                          </Button>
                        </div>
                      ))}
                    </div>

                    {/* Create Plan Modal */}
                    {showPlanModal && (
                      <div className="fixed inset-0 bg-black/80 backdrop-blur-sm flex items-center justify-center z-50 p-4">
                        <form onSubmit={handleCreatePlan} className="bg-zinc-900 border border-zinc-800 p-8 rounded-3xl max-w-md w-full space-y-5 animate-in fade-in zoom-in-95 duration-150 text-zinc-300">
                          <div>
                            <h3 className="text-xl font-bold text-white">Create New Pricing Plan</h3>
                            <p className="text-xs text-zinc-500 mt-1">Add a new access tier level for student checkouts.</p>
                          </div>

                          <div className="space-y-4">
                            <div>
                              <label className="block text-xs font-bold text-zinc-400 uppercase mb-1.5">Plan Name</label>
                              <input 
                                type="text" 
                                required
                                value={planForm.name} 
                                onChange={(e) => setPlanForm({ ...planForm, name: e.target.value })} 
                                className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-4 py-2.5 text-sm text-white focus:outline-none focus:border-zinc-700"
                                placeholder="e.g. Masterclass VIP"
                              />
                            </div>

                            <div className="grid grid-cols-2 gap-4">
                              <div>
                                <label className="block text-xs font-bold text-zinc-400 uppercase mb-1.5">Plan Code</label>
                                <input 
                                  type="text" 
                                  required
                                  value={planForm.code} 
                                  onChange={(e) => setPlanForm({ ...planForm, code: e.target.value })} 
                                  className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-4 py-2.5 text-sm text-white focus:outline-none focus:border-zinc-700 font-mono"
                                  placeholder="e.g. VIP_PRO"
                                />
                              </div>
                              <div>
                                <label className="block text-xs font-bold text-zinc-400 uppercase mb-1.5">Price (USD)</label>
                                <input 
                                  type="number" 
                                  step="0.01"
                                  required
                                  value={planForm.price} 
                                  onChange={(e) => setPlanForm({ ...planForm, price: e.target.value })} 
                                  className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-4 py-2.5 text-sm text-white focus:outline-none focus:border-zinc-700 font-mono"
                                />
                              </div>
                            </div>

                            <div>
                              <label className="block text-xs font-bold text-zinc-400 uppercase mb-1.5">Billing Interval</label>
                              <select
                                value={planForm.interval}
                                onChange={(e) => setPlanForm({ ...planForm, interval: e.target.value })}
                                className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-4 py-2.5 text-sm text-white focus:outline-none focus:border-zinc-700"
                              >
                                <option value="monthly">Monthly</option>
                                <option value="yearly">Yearly</option>
                                <option value="one-time">One-Time</option>
                              </select>
                            </div>
                          </div>

                          <div className="flex gap-3 justify-end pt-2">
                            <Button 
                              type="button" 
                              variant="ghost" 
                              onClick={() => setShowPlanModal(false)}
                              className="text-zinc-400 hover:text-white"
                            >
                              Cancel
                            </Button>
                            <Button 
                              type="submit" 
                              className="bg-primary text-black font-bold px-6"
                              style={{ backgroundColor: '#9ACD32', color: '#000' }}
                            >
                              Create Plan
                            </Button>
                          </div>
                        </form>
                      </div>
                    )}

                    {/* Edit Plan Price Modal */}
                    {selectedPlan && (
                      <div className="fixed inset-0 bg-black/80 backdrop-blur-sm flex items-center justify-center z-50 p-4">
                        <form onSubmit={handleSavePlan} className="bg-zinc-900 border border-zinc-800 p-8 rounded-3xl max-w-md w-full space-y-5 animate-in fade-in zoom-in-95 duration-150">
                          <div>
                            <h3 className="text-xl font-bold text-white">Modify Plan: {selectedPlan.name}</h3>
                            <p className="text-xs text-zinc-500 mt-1">Changes are pushed instantly to all client checkout flows.</p>
                            <div className="space-y-4 mt-4 text-zinc-300">
                            <div>
                              <label className="block text-xs font-bold text-zinc-400 uppercase mb-1.5">Plan Name</label>
                              <input 
                                type="text" 
                                required
                                value={editPlanName} 
                                onChange={(e) => setEditPlanName(e.target.value)} 
                                className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-4 py-2.5 text-sm text-white focus:outline-none focus:border-zinc-700"
                              />
                            </div>

                            <div className="grid grid-cols-2 gap-4">
                              <div>
                                <label className="block text-xs font-bold text-zinc-400 uppercase mb-1.5">Plan Code</label>
                                <input 
                                  type="text" 
                                  required
                                  value={editPlanCode} 
                                  onChange={(e) => setEditPlanCode(e.target.value)} 
                                  className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-4 py-2.5 text-sm text-white focus:outline-none focus:border-zinc-700 font-mono"
                                />
                              </div>
                              <div>
                                <label className="block text-xs font-bold text-zinc-400 uppercase mb-1.5">Price (USD)</label>
                                <input 
                                  type="number" 
                                  step="0.01"
                                  required
                                  value={editPlanPrice} 
                                  onChange={(e) => setEditPlanPrice(e.target.value)} 
                                  className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-4 py-2.5 text-sm text-white focus:outline-none focus:border-zinc-700 font-mono"
                                />
                              </div>
                            </div>

                            <div>
                              <label className="block text-xs font-bold text-zinc-400 uppercase mb-1.5">Billing Interval</label>
                              <select
                                value={editPlanInterval}
                                onChange={(e) => setEditPlanInterval(e.target.value)}
                                className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-4 py-2.5 text-sm text-white focus:outline-none focus:border-zinc-700"
                              >
                                <option value="monthly">Monthly</option>
                                <option value="yearly">Yearly</option>
                                <option value="one-time">One-Time</option>
                              </select>
                            </div>
                          </div>
                          </div>

                          <div className="flex gap-3 justify-end pt-2">
                            <Button 
                              type="button" 
                              variant="ghost" 
                              onClick={() => setSelectedPlan(null)}
                              className="text-zinc-400 hover:text-white"
                            >
                              Cancel
                            </Button>
                            <Button 
                              type="submit" 
                              disabled={isSavingPlan}
                              className="bg-primary text-black font-bold px-6"
                              style={{ backgroundColor: '#9ACD32', color: '#000' }}
                            >
                              {isSavingPlan ? "Saving Plan..." : "Save Pricing Details"}
                            </Button>
                          </div>
                        </form>
                      </div>
                    )}
                  </div>
                )}

                {/* 8. PROMO CODES TAB */}
                {activeTab === "promos" && (
                  <div className="space-y-6">
                    <div className="flex justify-between items-center">
                      <div>
                        <h2 className="text-2xl font-bold text-white">Promo Codes Manager</h2>
                        <p className="text-zinc-400 text-sm mt-1">
                          Create and monitor checkout discount coupons, tracking their total redemptions and expirations.
                        </p>
                      </div>
                      <Button
                        onClick={() => {
                          setPromoForm({
                            code: "",
                            type: "percentage",
                            value: "10.00",
                            max: "",
                            expiry: "",
                            is_active: true
                          })
                          setShowPromoModal(true)
                        }}
                        className="bg-primary hover:bg-primary/90 text-black font-semibold flex items-center gap-1.5"
                        style={{ backgroundColor: '#9ACD32', color: '#000' }}
                      >
                        <Plus className="w-4 h-4" /> Create Promo
                      </Button>
                    </div>

                    {promos.length === 0 ? (
                      <div className="text-center py-12 border border-dashed border-zinc-850 rounded-xl text-zinc-400">
                        No discount promo codes found. Click "Create Promo" to publish one!
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                        {promos.map((promo) => (
                          <div key={promo.code} className="bg-zinc-900/40 border border-zinc-850 p-6 rounded-2xl flex flex-col justify-between space-y-4 hover:border-zinc-800 transition-colors">
                            <div className="space-y-3">
                              <div className="flex justify-between items-start">
                                <div>
                                  <span className="text-sm font-mono font-bold text-white bg-zinc-950 px-3 py-1 rounded-lg border border-zinc-850">
                                    {promo.code}
                                  </span>
                                  <h4 className="text-xs text-zinc-500 mt-2">
                                    Created {new Date(promo.created_at).toLocaleDateString()}
                                  </h4>
                                </div>
                                <span className={`text-xs px-2.5 py-0.5 rounded-full font-bold ${
                                  promo.is_active 
                                    ? "bg-green-950/20 text-green-400 border border-green-900/35"
                                    : "bg-red-950/20 text-red-400 border border-red-900/35"
                                }`}>
                                  {promo.is_active ? "Active" : "Inactive"}
                                </span>
                              </div>

                              <div className="pt-2 grid grid-cols-2 gap-4">
                                <div className="bg-zinc-950/50 p-3 rounded-lg border border-zinc-900">
                                  <p className="text-[10px] uppercase font-bold text-zinc-500">Discount</p>
                                  <p className="text-lg font-extrabold text-white mt-0.5">
                                    {promo.discount_type === 'percentage' ? `${promo.discount_value}%` : `$${promo.discount_value}`} OFF
                                  </p>
                                </div>
                                <div className="bg-zinc-950/50 p-3 rounded-lg border border-zinc-900">
                                  <p className="text-[10px] uppercase font-bold text-zinc-500">Redemptions</p>
                                  <p className="text-lg font-extrabold text-white mt-0.5">
                                    {promo.redemptions_count} / {promo.max_redemptions || "∞"}
                                  </p>
                                </div>
                              </div>

                              {promo.expires_at && (
                                <p className="text-xs text-zinc-500 font-mono">
                                  Expires: {new Date(promo.expires_at).toLocaleString()}
                                </p>
                              )}
                            </div>

                            <Button
                              onClick={() => handleDeletePromo(promo.code)}
                              className="bg-red-950/20 hover:bg-red-950/40 text-red-400 font-semibold w-full mt-2 border border-red-900/35"
                            >
                              Delete Promo Code
                            </Button>
                          </div>
                        ))}
                      </div>
                    )}

                    {/* Create Promo Modal */}
                    {showPromoModal && (
                      <div className="fixed inset-0 bg-black/80 backdrop-blur-sm flex items-center justify-center z-50 p-4">
                        <form onSubmit={handleCreatePromo} className="bg-zinc-900 border border-zinc-800 p-8 rounded-3xl max-w-md w-full space-y-5 animate-in fade-in zoom-in-95 duration-150 text-zinc-300">
                          <div>
                            <h3 className="text-xl font-bold text-white">Create New Promo Code</h3>
                            <p className="text-xs text-zinc-500 mt-1">Publish discount vouchers for checkouts.</p>
                          </div>

                          <div className="space-y-4">
                            <div>
                              <label className="block text-xs font-bold text-zinc-400 uppercase mb-1.5">Promo Code Word</label>
                              <input 
                                type="text" 
                                required
                                value={promoForm.code} 
                                onChange={(e) => setPromoForm({ ...promoForm, code: e.target.value })} 
                                className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-4 py-2.5 text-sm text-white focus:outline-none focus:border-zinc-700 font-mono uppercase"
                                placeholder="e.g. ARCH50"
                              />
                            </div>

                            <div className="grid grid-cols-2 gap-4">
                              <div>
                                <label className="block text-xs font-bold text-zinc-400 uppercase mb-1.5">Discount Type</label>
                                <select
                                  value={promoForm.type}
                                  onChange={(e) => setPromoForm({ ...promoForm, type: e.target.value })}
                                  className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-4 py-2.5 text-sm text-white focus:outline-none focus:border-zinc-700"
                                >
                                  <option value="percentage">Percentage (%)</option>
                                  <option value="fixed">Fixed Amount ($)</option>
                                </select>
                              </div>
                              <div>
                                <label className="block text-xs font-bold text-zinc-400 uppercase mb-1.5">Discount Value</label>
                                <input 
                                  type="number" 
                                  step="0.01"
                                  required
                                  value={promoForm.value} 
                                  onChange={(e) => setPromoForm({ ...promoForm, value: e.target.value })} 
                                  className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-4 py-2.5 text-sm text-white focus:outline-none focus:border-zinc-700 font-mono"
                                />
                              </div>
                            </div>

                            <div className="grid grid-cols-2 gap-4">
                              <div>
                                <label className="block text-xs font-bold text-zinc-400 uppercase mb-1.5">Max Redemptions (Optional)</label>
                                <input 
                                  type="number" 
                                  value={promoForm.max} 
                                  onChange={(e) => setPromoForm({ ...promoForm, max: e.target.value })} 
                                  className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-4 py-2.5 text-sm text-white focus:outline-none focus:border-zinc-700 font-mono"
                                  placeholder="e.g. 100 (∞ if blank)"
                                />
                              </div>
                              <div>
                                <label className="block text-xs font-bold text-zinc-400 uppercase mb-1.5">Expiry Date (Optional)</label>
                                <input 
                                  type="datetime-local" 
                                  value={promoForm.expiry} 
                                  onChange={(e) => setPromoForm({ ...promoForm, expiry: e.target.value })} 
                                  className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-4 py-2.5 text-sm text-white focus:outline-none focus:border-zinc-700 font-mono"
                                />
                              </div>
                            </div>
                          </div>

                          <div className="flex gap-3 justify-end pt-2">
                            <Button 
                              type="button" 
                              variant="ghost" 
                              onClick={() => setShowPromoModal(false)}
                              className="text-zinc-400 hover:text-white"
                            >
                              Cancel
                            </Button>
                            <Button 
                              type="submit" 
                              className="bg-primary text-black font-bold px-6"
                              style={{ backgroundColor: '#9ACD32', color: '#000' }}
                            >
                              Create Promo
                            </Button>
                          </div>
                        </form>
                      </div>
                    )}
                  </div>
                )}

                {/* TESTIMONIALS TAB */}
                {activeTab === "testimonials" && (
                  <div className="space-y-6">
                    <div className="flex justify-between items-center">
                      <div>
                        <h2 className="text-2xl font-bold text-white">Testimonials Manager</h2>
                        <p className="text-zinc-400 text-sm mt-1">
                          Manage client quotes shown in the homepage carousel. Newest appear first.
                        </p>
                      </div>
                      <Button
                        onClick={() => {
                          setTestimonialForm({ name: "", role: "", organization: "", text: "" })
                          setEditingTestimonialId(null)
                          setShowTestimonialModal(true)
                        }}
                        className="bg-primary hover:bg-primary/90 text-black font-semibold flex items-center gap-1.5"
                        style={{ backgroundColor: '#9ACD32', color: '#000' }}
                      >
                        <Plus className="w-4 h-4" /> Add Testimonial
                      </Button>
                    </div>

                    {testimonials.length === 0 ? (
                      <div className="text-center py-12 border border-dashed border-zinc-850 rounded-xl text-zinc-400">
                        No testimonials yet. Click &quot;Add Testimonial&quot; to publish one!
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                        {testimonials.map((t) => (
                          <div key={t.id} className="bg-zinc-900/40 border border-zinc-850 p-6 rounded-2xl flex flex-col justify-between space-y-4 hover:border-zinc-800 transition-colors">
                            <div className="space-y-3">
                              <div className="flex justify-between items-start gap-3">
                                <div>
                                  <h4 className="text-sm font-bold text-white">{t.name}</h4>
                                  <p className="text-xs text-zinc-500">{t.role} @ {t.organization}</p>
                                </div>
                                <span className="text-xs text-zinc-500 font-mono whitespace-nowrap">
                                  {t.created_at ? new Date(t.created_at).toLocaleDateString() : ""}
                                </span>
                              </div>

                              <p className="text-sm text-zinc-300 italic leading-relaxed line-clamp-4">
                                &ldquo;{t.text}&rdquo;
                              </p>
                            </div>

                            <div className="flex gap-3 mt-2">
                              <Button
                                onClick={() => {
                                  setTestimonialForm({
                                    name: t.name || "",
                                    role: t.role || "",
                                    organization: t.organization || "",
                                    text: t.text || ""
                                  })
                                  setEditingTestimonialId(t.id)
                                  setShowTestimonialModal(true)
                                }}
                                className="bg-zinc-800 hover:bg-zinc-700 text-white font-semibold flex-1 border border-zinc-700 flex items-center justify-center gap-1.5"
                              >
                                <Edit3 className="w-4 h-4" /> Edit
                              </Button>
                              <Button
                                onClick={() => handleDeleteTestimonial(t.id, t.name)}
                                className="bg-red-950/20 hover:bg-red-950/40 text-red-400 font-semibold flex-1 border border-red-900/35"
                              >
                                Delete
                              </Button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}

                    {/* Create/Edit Testimonial Modal */}
                    {showTestimonialModal && (
                      <div className="fixed inset-0 bg-black/80 backdrop-blur-sm flex items-center justify-center z-50 p-4">
                        <form onSubmit={handleSaveTestimonial} className="bg-zinc-900 border border-zinc-800 p-8 rounded-3xl max-w-md w-full max-h-[90vh] overflow-y-auto space-y-5 animate-in fade-in zoom-in-95 duration-150 custom-scrollbar text-zinc-300">
                          <div>
                            <h3 className="text-xl font-bold text-white">{editingTestimonialId ? "Edit Testimonial" : "New Testimonial"}</h3>
                            <p className="text-xs text-zinc-500 mt-1">Shown in the homepage carousel once published.</p>
                          </div>

                          <div className="space-y-4">
                            <div>
                              <label className="block text-xs font-bold text-zinc-400 uppercase mb-1.5">Client Name</label>
                              <input
                                type="text"
                                required
                                maxLength={100}
                                value={testimonialForm.name}
                                onChange={(e) => setTestimonialForm({ ...testimonialForm, name: e.target.value })}
                                className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-4 py-2.5 text-sm text-white focus:outline-none focus:border-zinc-700"
                                placeholder="e.g. Srey Pich"
                              />
                            </div>

                            <div className="grid grid-cols-2 gap-4">
                              <div>
                                <label className="block text-xs font-bold text-zinc-400 uppercase mb-1.5">Role</label>
                                <input
                                  type="text"
                                  required
                                  maxLength={100}
                                  value={testimonialForm.role}
                                  onChange={(e) => setTestimonialForm({ ...testimonialForm, role: e.target.value })}
                                  className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-4 py-2.5 text-sm text-white focus:outline-none focus:border-zinc-700"
                                  placeholder="Creative Director"
                                />
                              </div>
                              <div>
                                <label className="block text-xs font-bold text-zinc-400 uppercase mb-1.5">Organization</label>
                                <input
                                  type="text"
                                  required
                                  maxLength={120}
                                  value={testimonialForm.organization}
                                  onChange={(e) => setTestimonialForm({ ...testimonialForm, organization: e.target.value })}
                                  className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-4 py-2.5 text-sm text-white focus:outline-none focus:border-zinc-700"
                                  placeholder="Luxe Properties"
                                />
                              </div>
                            </div>

                            <div>
                              <label className="block text-xs font-bold text-zinc-400 uppercase mb-1.5">Quote (max 600 characters)</label>
                              <textarea
                                required
                                rows={5}
                                maxLength={600}
                                value={testimonialForm.text}
                                onChange={(e) => setTestimonialForm({ ...testimonialForm, text: e.target.value })}
                                className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-4 py-2.5 text-sm text-white focus:outline-none focus:border-zinc-700 resize-none"
                                placeholder="What they said about working with you..."
                              />
                              <p className="text-[10px] text-zinc-500 mt-1">{testimonialForm.text.length}/600 characters</p>
                            </div>
                          </div>

                          <div className="flex gap-3 justify-end pt-2">
                            <Button
                              type="button"
                              variant="ghost"
                              onClick={() => setShowTestimonialModal(false)}
                              className="text-zinc-400 hover:text-white"
                            >
                              Cancel
                            </Button>
                            <Button
                              type="submit"
                              className="bg-primary text-black font-bold px-6"
                              style={{ backgroundColor: '#9ACD32', color: '#000' }}
                            >
                              {editingTestimonialId ? "Save Changes" : "Publish Testimonial"}
                            </Button>
                          </div>
                        </form>
                      </div>
                    )}
                  </div>
                )}

                {/* 15. PAYMENTS / ACCOUNTANT TAB */}
                {activeTab === "payments" && (() => {
                  const completedPayments = payments.filter((p: any) => p.payment_status === "completed")
                  const totalRevenue = completedPayments.reduce((sum: number, p: any) => sum + Number(p.amount), 0)
                  const pendingPaymentsCount = payments.filter((p: any) => p.payment_status === "pending").length

                  // -----------------------------
                  // A. LEDGER TAB PREPARATION
                  // -----------------------------
                  const filteredPayments = payments.filter((p: any) => {
                    if (paymentStatusFilter !== "all" && p.payment_status !== paymentStatusFilter) return false
                    if (paymentCourseFilter !== "all" && p.course_id !== paymentCourseFilter) return false
                    const studentName = (p.profiles?.full_name || "").toLowerCase()
                    const studentEmail = (p.profiles?.email || "").toLowerCase()
                    const billNo = (p.bill_number || "").toLowerCase()
                    const q = paymentSearch.trim().toLowerCase()
                    if (q && !studentName.includes(q) && !studentEmail.includes(q) && !billNo.includes(q)) return false
                    return true
                  })

                  const totalPaymentPages = Math.ceil(filteredPayments.length / paymentsPerPage)
                  const paginatedPayments = filteredPayments.slice((paymentPage - 1) * paymentsPerPage, paymentPage * paymentsPerPage)

                  const revenueByCourseMap: Record<string, number> = {}
                  completedPayments.forEach((p: any) => {
                    const title = p.courses?.title || p.subscription_plans?.name || "LMS Catalog Access"
                    revenueByCourseMap[title] = (revenueByCourseMap[title] || 0) + Number(p.amount)
                  })
                  const revenueChartData = Object.entries(revenueByCourseMap).map(([name, value]) => ({
                    name,
                    value: Math.round(value * 100) / 100
                  }))

                  const COLORS = ['#9ACD32', '#00e5ff', '#a855f7', '#f59e0b', '#ec4899', '#3b82f6', '#10b981']

                  // -----------------------------
                  // B. ANALYTICS TAB PREPARATION
                  // -----------------------------
                  const courseAnalyticsList = courses.map((c: any) => {
                    const courseId = c.course_id || c.id
                    const courseEnrollments = enrollments.filter((e: any) => e.course_id === courseId)
                    const coursePayments = payments.filter((p: any) => p.course_id === courseId && p.payment_status === "completed")
                    
                    const rev = coursePayments.reduce((sum: number, p: any) => sum + Number(p.amount), 0)
                    const paid = coursePayments.length
                    const manual = Math.max(0, courseEnrollments.length - paid)

                    // Average student progress
                    let progressSum = 0
                    let progressCount = 0
                    const courseLessons = lessons.filter((les: any) => les.course_id === courseId)
                    const totalLessonsCount = courseLessons.length

                    courseEnrollments.forEach((enroll: any) => {
                      const completedCount = progressLogs.filter((l: any) => 
                        l.student_id === enroll.student_id && 
                        l.course_id === courseId && 
                        l.is_completed
                      ).length
                      const progressPct = totalLessonsCount > 0 ? (completedCount / totalLessonsCount) * 100 : 0
                      progressSum += progressPct
                      progressCount++
                    })
                    const avgProgress = progressCount > 0 ? progressSum / progressCount : 0

                    return {
                      ...c,
                      courseId,
                      enrollmentCount: courseEnrollments.length,
                      revenue: rev,
                      paidCount: paid,
                      manualCount: manual,
                      avgProgress
                    }
                  })

                  // Filter course analytics list by search query
                  const filteredAnalytics = courseAnalyticsList.filter((item: any) => {
                    const title = (item.title || "").toLowerCase()
                    const software = (item.software_used || "").toLowerCase()
                    const q = paymentAnalyticsSearch.trim().toLowerCase()
                    if (q && !title.includes(q) && !software.includes(q)) return false
                    return true
                  })

                  // Sort course analytics
                  const sortedAnalytics = [...filteredAnalytics].sort((a: any, b: any) => {
                    if (paymentAnalyticsSort === "revenue") {
                      return b.revenue - a.revenue
                    }
                    return b.enrollmentCount - a.enrollmentCount
                  })

                  // -----------------------------
                  // C. SELECTED COURSE DETAIL PREPARATION
                  // -----------------------------
                  const activeDetailCourse = selectedCoursePaymentsId 
                    ? courses.find((c: any) => (c.course_id || c.id) === selectedCoursePaymentsId) 
                    : null
                  
                  const activeDetailEnrollments = activeDetailCourse
                    ? enrollments.filter((e: any) => e.course_id === (activeDetailCourse.course_id || activeDetailCourse.id))
                    : []
                  
                  const activeDetailPayments = activeDetailCourse
                    ? payments.filter((p: any) => p.course_id === (activeDetailCourse.course_id || activeDetailCourse.id) && p.payment_status === "completed")
                    : []
                  
                  const activeDetailRevenue = activeDetailPayments.reduce((sum: number, p: any) => sum + Number(p.amount), 0)
                  const activeDetailLessons = activeDetailCourse
                    ? lessons.filter((les: any) => les.course_id === (activeDetailCourse.course_id || activeDetailCourse.id))
                    : []
                  
                  // Map students list for course detail view
                  const activeDetailStudents = activeDetailEnrollments.map((enroll: any) => {
                    const studentProfile = profiles.find((p: any) => p.id === enroll.student_id)
                    const studentPayment = payments.find((p: any) => 
                      p.user_id === enroll.student_id && 
                      p.course_id === enroll.course_id && 
                      p.payment_status === "completed"
                    )
                    
                    const completedCount = progressLogs.filter((l: any) => 
                      l.student_id === enroll.student_id && 
                      l.course_id === enroll.course_id && 
                      l.is_completed
                    ).length
                    const totalCount = activeDetailLessons.length
                    const pct = totalCount > 0 ? (completedCount / totalCount) * 100 : 0

                    return {
                      id: enroll.student_id,
                      name: studentProfile?.full_name || "Unknown Student",
                      email: studentProfile?.email || "No Email",
                      avatar: studentProfile?.avatar_url,
                      enrollDate: enroll.enrolled_at,
                      admissionType: studentPayment ? "Paid (KHQR/Stripe)" : "Manual Access",
                      amountPaid: studentPayment ? Number(studentPayment.amount) : 0,
                      completedLessons: completedCount,
                      totalLessons: totalCount,
                      progressPercent: pct
                    }
                  })

                  // Filter active detail student list by search
                  const filteredDetailStudents = activeDetailStudents.filter((item: any) => {
                    const name = item.name.toLowerCase()
                    const email = item.email.toLowerCase()
                    const q = paymentsDetailSearch.trim().toLowerCase()
                    if (q && !name.includes(q) && !email.includes(q)) return false
                    return true
                  })

                  return (
                    <div className="space-y-6">
                      <div className="flex flex-col sm:flex-row justify-between sm:items-center gap-3">
                        <div>
                          <h2 className="text-2xl font-bold text-white flex items-center gap-2">
                            <DollarSign className="w-6 h-6 text-primary" style={{ color: '#9ACD32' }} />
                            Accounting &amp; Payment Ledger
                          </h2>
                          <p className="text-zinc-400 text-sm mt-1">
                            Audit ledger records, track course-level metrics, and manage student course sales.
                          </p>
                        </div>
                        
                        <div className="flex flex-wrap items-center gap-2.5 self-start sm:self-center">
                          <Button
                            type="button"
                            onClick={handleReconcileKhqr}
                            disabled={isReconcilingKhqr}
                            size="sm"
                            variant="outline"
                            className="border-zinc-700 bg-zinc-900/70 hover:bg-zinc-800 text-zinc-200 text-xs font-semibold rounded-xl"
                          >
                            {isReconcilingKhqr ? (
                              <>
                                <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" />
                                Checking Bakong...
                              </>
                            ) : (
                              <>
                                <RefreshCw className="w-3.5 h-3.5 mr-1.5 text-[#9ACD32]" />
                                Reconcile KHQR
                              </>
                            )}
                          </Button>

                          {/* Subtab Switches */}
                          <div className="flex bg-zinc-900/60 p-1 border border-zinc-800 rounded-xl">
                            <button
                              type="button"
                              onClick={() => setPaymentSubTab("ledger")}
                              className={`px-4 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                                paymentSubTab === "ledger"
                                  ? "bg-[#9ACD32] text-black shadow"
                                  : "text-zinc-400 hover:text-white"
                              }`}
                            >
                              Ledger Logs
                            </button>
                            <button
                              type="button"
                              onClick={() => setPaymentSubTab("analytics")}
                              className={`px-4 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                                paymentSubTab === "analytics"
                                  ? "bg-[#9ACD32] text-black shadow"
                                  : "text-zinc-400 hover:text-white"
                              }`}
                            >
                              Course Analytics
                            </button>
                          </div>
                        </div>
                      </div>

                      {bakongTokenHealth &&
                        (bakongTokenHealth.status === 'expired' ||
                          bakongTokenHealth.status === 'expiring_soon' ||
                          bakongTokenHealth.status === 'missing') && (
                          <div className={`p-4 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                            bakongTokenHealth.status === 'expired' || bakongTokenHealth.status === 'missing'
                              ? 'bg-red-950/25 border-red-900/50 text-red-300'
                              : 'bg-amber-950/25 border-amber-900/50 text-amber-300'
                          }`}>
                            <div className="flex items-start gap-2.5 text-xs leading-relaxed">
                              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                              <div>
                                <p className="font-bold">
                                  {bakongTokenHealth.status === 'missing'
                                    ? 'Bakong OpenAPI Access Token Missing'
                                    : bakongTokenHealth.status === 'expired'
                                      ? 'Bakong OpenAPI Access Token Expired'
                                      : `Bakong OpenAPI Access Token Expiring Soon (${bakongTokenHealth.daysRemaining}d left)`}
                                </p>
                                <p className="text-zinc-300 mt-0.5">
                                  {bakongTokenHealth.expiresAt
                                    ? `Token expiry: ${new Date(bakongTokenHealth.expiresAt).toLocaleString()}. Renew BAKONG_ACCESS_TOKEN on the Bakong Developer Portal and update your environment variables so KHQR payments verify automatically.`
                                    : 'Configure BAKONG_ACCESS_TOKEN in your environment variables so KHQR payments verify automatically.'}
                                </p>
                              </div>
                            </div>
                          </div>
                        )}

                      {/* Stat Cards */}
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-5">
                        <div className="bg-zinc-900/40 border border-zinc-850 p-5 rounded-xl">
                          <p className="text-xs text-zinc-400 uppercase tracking-wider font-semibold">Total Audited Revenue</p>
                          <p className="text-3xl font-bold text-white mt-2" style={{ color: '#9ACD32' }}>
                            ${totalRevenue.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                          </p>
                        </div>
                        
                        <div className="bg-zinc-900/40 border border-zinc-850 p-5 rounded-xl">
                          <p className="text-xs text-zinc-400 uppercase tracking-wider font-semibold">Successful Receipts</p>
                          <p className="text-3xl font-bold text-white mt-2">{completedPayments.length}</p>
                        </div>
                        
                        <div className="bg-zinc-900/40 border border-zinc-850 p-5 rounded-xl">
                          <p className="text-xs text-zinc-400 uppercase tracking-wider font-semibold">Pending Approvals</p>
                          <p className="text-3xl font-bold text-amber-400 mt-2">{pendingPaymentsCount}</p>
                        </div>
                      </div>

                      {/* Render subtab: LEDGER LOGS */}
                      {paymentSubTab === "ledger" && (
                        <div className="space-y-6">
                          {awaitingKhqrSessions.length > 0 && (
                            <div className="bg-zinc-900/25 border border-zinc-850 p-5 rounded-2xl space-y-3">
                              <div className="flex items-center justify-between gap-2">
                                <div>
                                  <h3 className="text-sm font-bold text-white">
                                    Awaiting KHQR Checkout Sessions ({awaitingKhqrSessions.length})
                                  </h3>
                                  <p className="text-xs text-zinc-400 mt-0.5">
                                    Active or closed-tab QR intents not yet written to the completed ledger. Click Verify Bakong to check if the student completed payment.
                                  </p>
                                </div>
                              </div>
                              <div className="overflow-x-auto border border-zinc-850 rounded-xl">
                                <table className="w-full text-left border-collapse text-xs">
                                  <thead>
                                    <tr className="bg-zinc-900/60 border-b border-zinc-850 text-zinc-400 font-semibold uppercase">
                                      <th className="p-3">Student</th>
                                      <th className="p-3">Item</th>
                                      <th className="p-3">Bill #</th>
                                      <th className="p-3">Amount</th>
                                      <th className="p-3">Expires</th>
                                      <th className="p-3 text-right">Action</th>
                                    </tr>
                                  </thead>
                                  <tbody className="divide-y divide-zinc-900">
                                    {awaitingKhqrSessions.map((s: any) => (
                                      <tr key={s.session_id} className="text-zinc-300">
                                        <td className="p-3">
                                          <p className="font-semibold text-white">{s.profiles?.full_name || 'Student'}</p>
                                          <p className="text-[10px] text-zinc-500">{s.profiles?.email || ''}</p>
                                        </td>
                                        <td className="p-3">{s.courses?.title || s.subscription_plans?.name || 'Course / Plan'}</td>
                                        <td className="p-3 font-mono text-[11px] text-zinc-400">{s.bill_number}</td>
                                        <td className="p-3 font-semibold text-white">${Number(s.amount).toFixed(2)}</td>
                                        <td className="p-3 text-zinc-400">
                                          {s.expires_at ? new Date(s.expires_at).toLocaleString() : 'N/A'}
                                        </td>
                                        <td className="p-3 text-right">
                                          <Button
                                            type="button"
                                            size="sm"
                                            variant="outline"
                                            disabled={verifyingBillNumber === s.bill_number}
                                            onClick={() => handleVerifyBakongBill(s.bill_number)}
                                            className="border-zinc-700 text-xs hover:bg-zinc-800 text-zinc-200"
                                          >
                                            {verifyingBillNumber === s.bill_number ? (
                                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                            ) : (
                                              'Verify Bakong'
                                            )}
                                          </Button>
                                        </td>
                                      </tr>
                                    ))}
                                  </tbody>
                                </table>
                              </div>
                            </div>
                          )}

                          {/* Revenue Chart Section */}
                          {revenueChartData.length > 0 && (
                            <div className="bg-zinc-900/20 border border-zinc-850 p-6 rounded-2xl space-y-4">
                              <h3 className="text-sm font-bold text-zinc-400 uppercase tracking-wider">Revenue Distribution by Item</h3>
                              <div className="grid grid-cols-1 md:grid-cols-2 gap-6 items-center">
                                <div className="h-64 flex justify-center items-center">
                                  <ResponsiveContainer width="100%" height="100%">
                                    <PieChart>
                                      <Pie
                                        data={revenueChartData}
                                        cx="50%"
                                        cy="50%"
                                        innerRadius={60}
                                        outerRadius={80}
                                        paddingAngle={5}
                                        dataKey="value"
                                      >
                                        {revenueChartData.map((entry, index) => (
                                          <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                                        ))}
                                      </Pie>
                                      <Tooltip 
                                        contentStyle={{ backgroundColor: '#09090b', borderColor: '#27272a', borderRadius: '12px' }}
                                        itemStyle={{ color: '#fff' }}
                                        formatter={(value: any) => [`$${Number(value).toFixed(2)}`, 'Revenue']}
                                      />
                                    </PieChart>
                                  </ResponsiveContainer>
                                </div>
                                <div className="space-y-3">
                                  <h4 className="text-xs font-bold text-zinc-400 uppercase tracking-wider">Share breakdown</h4>
                                  <div className="space-y-2 max-h-52 overflow-y-auto pr-2 custom-scrollbar">
                                    {revenueChartData.map((item, idx) => {
                                      const pct = (item.value / totalRevenue) * 100
                                      return (
                                        <div key={item.name} className="flex items-center justify-between text-sm">
                                          <div className="flex items-center gap-2 text-zinc-300 truncate max-w-xs">
                                            <span className="w-3 h-3 rounded-full flex-shrink-0" style={{ backgroundColor: COLORS[idx % COLORS.length] }} />
                                            <span className="truncate">{item.name}</span>
                                          </div>
                                          <span className="font-semibold text-white whitespace-nowrap">
                                            ${item.value.toFixed(2)} ({pct.toFixed(1)}%)
                                          </span>
                                        </div>
                                      )
                                    })}
                                  </div>
                                </div>
                              </div>
                            </div>
                          )}

                          {/* Filters and Search */}
                          <div className="grid grid-cols-1 sm:grid-cols-4 gap-4 bg-zinc-900/10 p-4 border border-zinc-850 rounded-xl">
                            <div className="sm:col-span-2">
                              <label className="block text-[10px] font-bold text-zinc-400 uppercase mb-1">Search student, email, or bill #</label>
                              <input 
                                type="text"
                                value={paymentSearch}
                                onChange={(e) => {
                                  setPaymentSearch(e.target.value)
                                  setPaymentPage(1)
                                }}
                                placeholder="Search by student name, email, or BILL-xxxx..."
                                className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-4 py-2 text-sm text-white focus:outline-none focus:border-zinc-700"
                              />
                            </div>
                            <div>
                              <label className="block text-[10px] font-bold text-zinc-400 uppercase mb-1">Filter by Course</label>
                              <select
                                value={paymentCourseFilter}
                                onChange={(e) => {
                                  setPaymentCourseFilter(e.target.value)
                                  setPaymentPage(1)
                                }}
                                className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-4 py-2 text-sm text-white focus:outline-none focus:border-zinc-700 font-sans"
                              >
                                <option value="all">All Courses</option>
                                {courses.map((c: any) => (
                                  <option key={c.course_id || c.id} value={c.course_id || c.id}>
                                    {c.title}
                                  </option>
                                ))}
                              </select>
                            </div>
                            <div>
                              <label className="block text-[10px] font-bold text-zinc-400 uppercase mb-1">Payment Status</label>
                              <select
                                value={paymentStatusFilter}
                                onChange={(e: any) => {
                                  setPaymentStatusFilter(e.target.value)
                                  setPaymentPage(1)
                                }}
                                className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-4 py-2 text-sm text-white focus:outline-none focus:border-zinc-700"
                              >
                                <option value="all">All Transactions</option>
                                <option value="completed">Completed</option>
                                <option value="pending">Pending</option>
                                <option value="failed">Failed</option>
                                <option value="expired">Expired</option>
                              </select>
                            </div>
                          </div>

                          {/* Ledgers table */}
                          <div className="overflow-x-auto border border-zinc-850 rounded-xl">
                            <table className="w-full text-left border-collapse text-sm">
                              <thead>
                                <tr className="bg-zinc-900/60 border-b border-zinc-850 text-zinc-400 font-semibold uppercase text-xs">
                                  <th className="p-4">Student</th>
                                  <th className="p-4">Item Paid For</th>
                                  <th className="p-4">Bill Number</th>
                                  <th className="p-4">Amount</th>
                                  <th className="p-4">Method</th>
                                  <th className="p-4">Date</th>
                                  <th className="p-4">Status</th>
                                  <th className="p-4 text-right">Actions</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-zinc-900">
                                {paginatedPayments.length === 0 ? (
                                  <tr>
                                    <td colSpan={8} className="p-8 text-center text-zinc-500">
                                      No transaction matching filters found.
                                    </td>
                                  </tr>
                                ) : (
                                  paginatedPayments.map((p: any) => {
                                    const studentName = p.profiles?.full_name || "Unknown Student"
                                    const studentEmail = p.profiles?.email || ""
                                    const studentAvatar = p.profiles?.avatar_url
                                    const itemName = p.courses?.title || p.subscription_plans?.name || "LMS Catalog Access"
                                    const courseId = p.course_id
                                    return (
                                      <tr key={p.transaction_id} className="hover:bg-zinc-900/10 text-zinc-300">
                                        <td className="p-4">
                                          <div className="flex items-center gap-2.5">
                                            {studentAvatar ? (
                                              <img src={studentAvatar} alt="" className="w-7 h-7 rounded-full" />
                                            ) : (
                                              <div className="w-7 h-7 rounded-full bg-zinc-800 flex items-center justify-center text-xs font-bold text-zinc-400">
                                                {studentName.charAt(0).toUpperCase()}
                                              </div>
                                            )}
                                            <div className="truncate max-w-[150px]">
                                              <p className="font-semibold text-white truncate">{studentName}</p>
                                              <p className="text-[10px] text-zinc-500 truncate">{studentEmail}</p>
                                            </div>
                                          </div>
                                        </td>
                                        <td className="p-4 font-medium text-zinc-200 max-w-[160px] truncate">
                                          {courseId ? (
                                            <button
                                              type="button"
                                              onClick={() => setSelectedCoursePaymentsId(courseId)}
                                              className="hover:underline text-left hover:text-[#9ACD32] transition-colors truncate block w-full cursor-pointer"
                                              title="Click to view analytics"
                                            >
                                              {itemName}
                                            </button>
                                          ) : (
                                            <span title={itemName}>{itemName}</span>
                                          )}
                                        </td>
                                        <td className="p-4 font-mono text-[11px] text-zinc-400 whitespace-nowrap">
                                          {p.bill_number}
                                        </td>
                                        <td className="p-4 font-semibold text-white whitespace-nowrap">
                                          ${Number(p.amount).toFixed(2)}
                                        </td>
                                        <td className="p-4 text-xs text-zinc-400 capitalize">
                                          {p.payment_method?.replace(/_/g, ' ') || 'N/A'}
                                        </td>
                                        <td className="p-4 text-xs text-zinc-500 whitespace-nowrap">
                                          {p.created_at ? new Date(p.created_at).toLocaleDateString() : 'N/A'}
                                        </td>
                                        <td className="p-4">
                                          <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
                                            p.payment_status === 'completed'
                                              ? 'bg-green-950/20 text-green-400 border-green-900/30'
                                              : p.payment_status === 'pending'
                                                ? 'bg-amber-950/20 text-amber-400 border-amber-900/30 animate-pulse'
                                                : 'bg-zinc-850 text-zinc-400 border-zinc-800'
                                          }`}>
                                            {p.payment_status}
                                          </span>
                                        </td>
                                        <td className="p-4 text-right">
                                          {p.payment_status === 'pending' ? (
                                            <div className="inline-flex items-center gap-2 justify-end">
                                              {p.payment_method === 'bakong_khqr' && (
                                                <Button
                                                  type="button"
                                                  onClick={() => handleVerifyBakongBill(p.bill_number)}
                                                  disabled={verifyingBillNumber === p.bill_number}
                                                  size="sm"
                                                  variant="outline"
                                                  className="border-zinc-700 text-zinc-200 hover:bg-zinc-800 text-[11px] font-semibold py-1 px-2.5 rounded-lg"
                                                >
                                                  {verifyingBillNumber === p.bill_number ? (
                                                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                                  ) : (
                                                    'Verify Bakong'
                                                  )}
                                                </Button>
                                              )}
                                              <Button
                                                onClick={() => handleManualCompletePayment(p.transaction_id, studentName, p.amount)}
                                                disabled={isApprovingTx === p.transaction_id}
                                                size="sm"
                                                className="bg-primary hover:bg-primary/90 text-black text-[11px] font-bold py-1 px-2.5 rounded-lg transition-all"
                                                style={{ backgroundColor: '#9ACD32', color: '#000' }}
                                              >
                                                {isApprovingTx === p.transaction_id ? (
                                                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                                ) : (
                                                  'Approve'
                                                )}
                                              </Button>
                                            </div>
                                          ) : (
                                            <span className="text-[11px] text-zinc-500 font-medium italic">Settled</span>
                                          )}
                                        </td>
                                      </tr>
                                    )
                                  })
                                )}
                              </tbody>
                            </table>
                          </div>

                          {/* Pagination Controls */}
                          {totalPaymentPages > 1 && (
                            <div className="flex items-center justify-between pt-2">
                              <p className="text-xs text-zinc-500">
                                Showing page {paymentPage} of {totalPaymentPages} ({filteredPayments.length} results)
                              </p>
                              <div className="flex gap-2">
                                <Button
                                  disabled={paymentPage === 1}
                                  onClick={() => setPaymentPage(p => p - 1)}
                                  size="sm"
                                  variant="outline"
                                  className="border-zinc-800 text-xs hover:bg-zinc-900 text-zinc-300"
                                >
                                  <ChevronLeft className="w-4 h-4" /> Previous
                                </Button>
                                <Button
                                  disabled={paymentPage === totalPaymentPages}
                                  onClick={() => setPaymentPage(p => p + 1)}
                                  size="sm"
                                  variant="outline"
                                  className="border-zinc-800 text-xs hover:bg-zinc-900 text-zinc-300"
                                >
                                  Next <ChevronRight className="w-4 h-4" />
                                </Button>
                              </div>
                            </div>
                          )}
                        </div>
                      )}

                      {/* Render subtab: COURSE PERFORMANCE ANALYTICS */}
                      {paymentSubTab === "analytics" && (
                        <div className="space-y-6">
                          {/* Sorter and Search */}
                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 bg-zinc-900/10 p-4 border border-zinc-850 rounded-xl">
                            <div className="sm:col-span-2">
                              <label className="block text-[10px] font-bold text-zinc-400 uppercase mb-1">Search Course Title or Software</label>
                              <input 
                                type="text"
                                value={paymentAnalyticsSearch}
                                onChange={(e) => setPaymentAnalyticsSearch(e.target.value)}
                                placeholder="Search by course title, SketchUp, Photoshop..."
                                className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-4 py-2 text-sm text-white focus:outline-none focus:border-zinc-700"
                              />
                            </div>
                            <div>
                              <label className="block text-[10px] font-bold text-zinc-400 uppercase mb-1">Sort Leaderboard By</label>
                              <select
                                value={paymentAnalyticsSort}
                                onChange={(e: any) => setPaymentAnalyticsSort(e.target.value)}
                                className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-4 py-2 text-sm text-white focus:outline-none focus:border-zinc-700"
                              >
                                <option value="students">Popularity (Students Enrolled)</option>
                                <option value="revenue">Financial Revenue Generated</option>
                              </select>
                            </div>
                          </div>

                          {/* Leaderboard Table */}
                          <div className="overflow-x-auto border border-zinc-850 rounded-xl font-sans">
                            <table className="w-full text-left border-collapse text-sm">
                              <thead>
                                <tr className="bg-zinc-900/60 border-b border-zinc-850 text-zinc-400 font-semibold uppercase text-xs">
                                  <th className="p-4">Course</th>
                                  <th className="p-4">Difficulty</th>
                                  <th className="p-4">Software Used</th>
                                  <th className="p-4">Price</th>
                                  <th className="p-4">Total Revenue</th>
                                  <th className="p-4">Total Students</th>
                                  <th className="p-4">Paid Ratio</th>
                                  <th className="p-4 text-right">Actions</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-zinc-900">
                                {sortedAnalytics.length === 0 ? (
                                  <tr>
                                    <td colSpan={8} className="p-8 text-center text-zinc-500">
                                      No courses matched search query.
                                    </td>
                                  </tr>
                                ) : (
                                  sortedAnalytics.map((c: any) => {
                                    const pctPaid = c.enrollmentCount > 0 ? (c.paidCount / c.enrollmentCount) * 100 : 0
                                    return (
                                      <tr key={c.courseId} className="hover:bg-zinc-900/10 text-zinc-300">
                                        <td className="p-4">
                                          <button
                                            type="button"
                                            onClick={() => setSelectedCoursePaymentsId(c.courseId)}
                                            className="font-bold text-white hover:underline text-left hover:text-[#9ACD32] cursor-pointer"
                                          >
                                            {c.title}
                                          </button>
                                        </td>
                                        <td className="p-4">
                                          <span className="capitalize text-xs px-2 py-0.5 bg-zinc-800 text-zinc-400 rounded-full border border-zinc-700">
                                            {c.difficulty || 'All'}
                                          </span>
                                        </td>
                                        <td className="p-4 text-xs text-zinc-400 max-w-[130px] truncate" title={c.software_used}>
                                          {c.software_used || 'General'}
                                        </td>
                                        <td className="p-4 font-mono text-zinc-300 font-medium">
                                          ${c.price ? Number(c.price).toFixed(2) : '49.99'}
                                        </td>
                                        <td className="p-4 font-bold text-white whitespace-nowrap">
                                          ${c.revenue.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                                        </td>
                                        <td className="p-4 font-semibold text-white">
                                          {c.enrollmentCount}
                                        </td>
                                        <td className="p-4 text-xs text-zinc-400 whitespace-nowrap">
                                          {c.paidCount} / {c.enrollmentCount} ({pctPaid.toFixed(0)}%)
                                        </td>
                                        <td className="p-4 text-right">
                                          <Button
                                            onClick={() => setSelectedCoursePaymentsId(c.courseId)}
                                            size="sm"
                                            variant="outline"
                                            className="border-zinc-855 text-xs text-zinc-300 hover:text-white"
                                          >
                                            View Analytics
                                          </Button>
                                        </td>
                                      </tr>
                                    )
                                  })
                                )}
                              </tbody>
                            </table>
                          </div>
                        </div>
                      )}

                      {/* -----------------------------
                          COURSE DETAILS OVERLAY MODAL
                          ----------------------------- */}
                      {selectedCoursePaymentsId && activeDetailCourse && (() => {
                        const totalLessonsCount = activeDetailLessons.length
                        const avgProgressSum = activeDetailStudents.reduce((sum, s) => sum + s.progressPercent, 0)
                        const avgProgress = activeDetailStudents.length > 0 ? avgProgressSum / activeDetailStudents.length : 0

                        return (
                          <div className="fixed inset-0 bg-black/85 backdrop-blur-sm flex items-center justify-center z-50 p-4 animate-in fade-in duration-200">
                            <div className="bg-zinc-900 border border-zinc-800 p-6 sm:p-8 rounded-3xl max-w-4xl w-full max-h-[90vh] overflow-y-auto space-y-6 custom-scrollbar text-zinc-300 shadow-2xl relative font-sans">
                              
                              {/* Close Button */}
                              <button 
                                type="button"
                                onClick={() => {
                                  setSelectedCoursePaymentsId(null)
                                  setPaymentsDetailSearch("")
                                }}
                                className="absolute top-4 right-4 bg-zinc-800 hover:bg-zinc-700 text-zinc-400 hover:text-white w-8 h-8 rounded-full flex items-center justify-center transition-colors cursor-pointer text-xl font-bold"
                              >
                                &times;
                              </button>

                              <div className="flex flex-col md:flex-row md:justify-between md:items-start gap-4 pr-8">
                                <div>
                                  <span className="text-xs font-bold text-primary tracking-widest uppercase" style={{ color: '#9ACD32' }}>
                                    Course Performance details
                                  </span>
                                  <h3 className="text-2xl font-bold text-white mt-1">{activeDetailCourse.title}</h3>
                                  <p className="text-xs text-zinc-500 mt-1">
                                    {activeDetailCourse.software_used} &bull; Difficulty: <span className="capitalize">{activeDetailCourse.difficulty}</span> &bull; Instructor: {activeDetailCourse.instructor || 'Sambath Bun'}
                                  </p>
                                </div>
                                <div className="flex gap-2 self-start md:self-center">
                                  <Button
                                    type="button"
                                    onClick={() => exportCourseToExcel(activeDetailCourse, activeDetailStudents)}
                                    size="sm"
                                    className="bg-green-600 hover:bg-green-700 text-white text-xs font-bold px-3 py-1.5 rounded-xl flex items-center gap-1.5 cursor-pointer shadow-md transition-all"
                                  >
                                    <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 10v6m0 0l-3-3m3 3l3-3m2 8H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                                    </svg>
                                    Export Excel
                                  </Button>
                                  <Button
                                    type="button"
                                    onClick={() => exportCourseToPDF(activeDetailCourse, activeDetailStudents, activeDetailRevenue)}
                                    size="sm"
                                    className="bg-red-600 hover:bg-red-700 text-white text-xs font-bold px-3 py-1.5 rounded-xl flex items-center gap-1.5 cursor-pointer shadow-md transition-all"
                                  >
                                    <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 10v6m0 0l-3-3m3 3l3-3m2 8H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                                    </svg>
                                    Export PDF
                                  </Button>
                                </div>
                              </div>

                              {/* Performance Widgets */}
                              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                                <div className="bg-zinc-950 p-4 border border-zinc-850 rounded-2xl">
                                  <p className="text-[10px] text-zinc-400 uppercase tracking-wider font-semibold">Total Revenue</p>
                                  <p className="text-xl font-bold text-white mt-1" style={{ color: '#9ACD32' }}>
                                    ${activeDetailRevenue.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                                  </p>
                                </div>
                                <div className="bg-zinc-950 p-4 border border-zinc-850 rounded-2xl">
                                  <p className="text-[10px] text-zinc-400 uppercase tracking-wider font-semibold">Total Enrolled</p>
                                  <p className="text-xl font-bold text-white mt-1">{activeDetailEnrollments.length}</p>
                                </div>
                                <div className="bg-zinc-950 p-4 border border-zinc-850 rounded-2xl">
                                  <p className="text-[10px] text-zinc-400 uppercase tracking-wider font-semibold">Paid vs Manual</p>
                                  <p className="text-xl font-bold text-white mt-1 text-sm">
                                    {activeDetailPayments.length} Paid / {Math.max(0, activeDetailEnrollments.length - activeDetailPayments.length)} Free
                                  </p>
                                </div>
                                <div className="bg-zinc-950 p-4 border border-zinc-850 rounded-2xl">
                                  <p className="text-[10px] text-zinc-400 uppercase tracking-wider font-semibold">Average Progress</p>
                                  <p className="text-xl font-bold text-white mt-1">{avgProgress.toFixed(0)}%</p>
                                </div>
                              </div>

                              {/* Student List Filters */}
                              <div className="space-y-4">
                                <div className="flex flex-col sm:flex-row justify-between sm:items-center gap-2">
                                  <h4 className="text-sm font-bold text-white uppercase tracking-wider">Student Roster ({filteredDetailStudents.length})</h4>
                                  <input
                                    type="text"
                                    value={paymentsDetailSearch}
                                    onChange={(e) => setPaymentsDetailSearch(e.target.value)}
                                    placeholder="Search by student name or email..."
                                    className="bg-zinc-955 border border-zinc-800 rounded-xl px-4 py-1.5 text-xs text-white focus:outline-none focus:border-zinc-705 w-full sm:w-64"
                                  />
                                </div>

                                {/* Student list table */}
                                <div className="overflow-x-auto border border-zinc-850 rounded-xl">
                                  <table className="w-full text-left border-collapse text-xs">
                                    <thead>
                                      <tr className="bg-zinc-950 border-b border-zinc-850 text-zinc-400 font-semibold uppercase text-[10px]">
                                        <th className="p-3">Student</th>
                                        <th className="p-3">Admission Type</th>
                                        <th className="p-3">Amount Paid</th>
                                        <th className="p-3">Enrollment Date</th>
                                        <th className="p-3">Progress Completed</th>
                                        <th className="p-3 text-right">Progress %</th>
                                      </tr>
                                    </thead>
                                    <tbody className="divide-y divide-zinc-955 bg-zinc-900/20">
                                      {filteredDetailStudents.length === 0 ? (
                                        <tr>
                                          <td colSpan={6} className="p-8 text-center text-zinc-500">
                                            No students found enrolled in this course matching filters.
                                          </td>
                                        </tr>
                                      ) : (
                                        filteredDetailStudents.map((stud: any) => (
                                          <tr key={stud.id} className="hover:bg-zinc-950/40 text-zinc-300">
                                            <td className="p-3">
                                              <div className="flex items-center gap-2">
                                                {stud.avatar ? (
                                                  <img src={stud.avatar} alt="" className="w-6 h-6 rounded-full" />
                                                ) : (
                                                  <div className="w-6 h-6 rounded-full bg-zinc-850 flex items-center justify-center text-[10px] font-bold text-zinc-400">
                                                    {stud.name.charAt(0).toUpperCase()}
                                                  </div>
                                                )}
                                                <div>
                                                  <p className="font-semibold text-white">{stud.name}</p>
                                                  <p className="text-[10px] text-zinc-500">{stud.email}</p>
                                                </div>
                                              </div>
                                            </td>
                                            <td className="p-3">
                                              <span className={`px-2 py-0.5 rounded-full text-[9px] font-semibold border ${
                                                stud.admissionType === 'Paid (KHQR/Stripe)'
                                                  ? 'bg-green-950/20 text-green-400 border-green-900/30'
                                                  : 'bg-zinc-800 text-zinc-400 border-zinc-700'
                                              }`}>
                                                {stud.admissionType}
                                              </span>
                                            </td>
                                            <td className="p-3 font-semibold text-white">
                                              ${stud.amountPaid.toFixed(2)}
                                            </td>
                                            <td className="p-3 text-zinc-550">
                                              {stud.enrollDate ? new Date(stud.enrollDate).toLocaleDateString() : 'N/A'}
                                            </td>
                                            <td className="p-3 text-zinc-400 font-medium">
                                              {stud.completedLessons} / {stud.totalLessons} modules
                                            </td>
                                            <td className="p-3 text-right">
                                              <div className="flex items-center justify-end gap-2">
                                                <div className="w-16 bg-zinc-800 h-1.5 rounded-full overflow-hidden">
                                                  <div 
                                                    className="bg-primary h-full" 
                                                    style={{ width: `${stud.progressPercent}%`, backgroundColor: '#9ACD32' }} 
                                                  />
                                                </div>
                                                <span className="font-mono text-zinc-200 font-bold whitespace-nowrap">{stud.progressPercent.toFixed(0)}%</span>
                                              </div>
                                            </td>
                                          </tr>
                                        ))
                                      )}
                                    </tbody>
                                  </table>
                                </div>
                              </div>

                              <div className="flex justify-end pt-2 border-t border-zinc-850">
                                <Button
                                  type="button"
                                  onClick={() => {
                                    setSelectedCoursePaymentsId(null)
                                    setPaymentsDetailSearch("")
                                  }}
                                  className="bg-zinc-850 hover:bg-zinc-800 text-white font-semibold px-6 rounded-xl cursor-pointer"
                                >
                                  Close
                                </Button>
                              </div>
                            </div>
                          </div>
                        )
                      })()}
                    </div>
                  )
                })()}
              </>
            )}

        {/* ======================================================== */}
        {/* ==================== CRUD MODALS ======================== */}
        {/* ======================================================== */}

        {/* Course Form Modal removed - handled on separate pages */}

        {/* 2. PROJECT FORM MODAL */}
        {showProjectModal && (
          <div className="fixed inset-0 bg-black/80 backdrop-blur-md flex items-center justify-center z-50 p-4">
            <form onSubmit={handleSaveProject} className="bg-zinc-900 border border-zinc-800 p-8 rounded-3xl max-w-lg w-full max-h-[90vh] overflow-y-auto space-y-5 animate-in fade-in zoom-in-95 duration-150 custom-scrollbar text-zinc-350">
              <div>
                <h3 className="text-xl font-bold text-white">{editingProject ? "Modify Project Showcase" : "Publish New Render Showcase"}</h3>
                <p className="text-xs text-zinc-500 mt-1">Specify visualization parameters, category, and covers.</p>
              </div>

              <div className="space-y-4">
                <div>
                  <label className="block text-xs font-bold text-zinc-400 uppercase mb-1.5">Project Title</label>
                  <input 
                    type="text" 
                    required 
                    value={projectForm.title} 
                    onChange={(e) => setProjectForm({ ...projectForm, title: e.target.value })} 
                    className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-4 py-2.5 text-sm text-white focus:outline-none focus:border-zinc-700" 
                    placeholder="e.g. Modern Concrete Villa"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-bold text-zinc-400 uppercase mb-1.5">Slug (URL string)</label>
                    <input 
                      type="text" 
                      required 
                      value={projectForm.slug} 
                      onChange={(e) => setProjectForm({ ...projectForm, slug: e.target.value })} 
                      className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-4 py-2.5 text-sm text-white focus:outline-none focus:border-zinc-700 font-mono" 
                      placeholder="e.g. modern-concrete-villa"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-zinc-400 uppercase mb-1.5">Category</label>
                    <select 
                      value={projectForm.category} 
                      onChange={(e) => setProjectForm({ ...projectForm, category: e.target.value })} 
                      className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-4 py-2.5 text-sm text-white focus:outline-none focus:border-zinc-700"
                    >
                      <option>Interior</option>
                      <option>Exterior</option>
                      <option>Residential</option>
                      <option>Office</option>
                      <option>Commercial</option>
                      <option>Institutional</option>
                      <option>Landscape</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-zinc-400 uppercase mb-1.5">Cover Image</label>
                  <div className="space-y-3">
                    <div className="flex items-center gap-2">
                      <input 
                        type="text" 
                        required 
                        value={projectForm.image} 
                        onChange={(e) => setProjectForm({ ...projectForm, image: e.target.value })} 
                        className="flex-grow bg-zinc-950 border border-zinc-800 rounded-xl px-4 py-2.5 text-sm text-white focus:outline-none focus:border-zinc-700" 
                        placeholder="https://images.unsplash.com/..."
                      />
                      <input
                        type="file"
                        accept="image/*"
                        onChange={handleProjectImageUpload}
                        className="hidden"
                        id="project-image-file"
                        disabled={uploadingImage}
                      />
                      <label
                        htmlFor="project-image-file"
                        className={`bg-zinc-800 hover:bg-zinc-700 text-white text-xs font-semibold px-4 py-2.5 rounded-xl flex items-center justify-center cursor-pointer transition-colors border border-zinc-800 shrink-0 ${uploadingImage ? 'opacity-50 cursor-not-allowed' : ''}`}
                      >
                        {uploadingImage ? 'Uploading...' : 'Choose File'}
                      </label>
                    </div>
                    {projectForm.image && (
                      <div className="relative w-28 h-16 rounded overflow-hidden border border-zinc-800 bg-zinc-950">
                        <img 
                          src={getMediaUrl(projectForm.image)} 
                          onError={(e) => {
                            e.currentTarget.src = "/placeholder.svg"
                          }}
                          alt="Cover preview" 
                          className="w-full h-full object-cover"
                        />
                      </div>
                    )}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-zinc-400 uppercase mb-1.5">Software Stack (Comma separated)</label>
                  <input 
                    type="text" 
                    value={projectForm.software} 
                    onChange={(e) => setProjectForm({ ...projectForm, software: e.target.value })} 
                    className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-4 py-2.5 text-sm text-white focus:outline-none focus:border-zinc-700" 
                    placeholder="SketchUp, Lumion, Photoshop"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-bold text-zinc-400 uppercase mb-1.5">Project Year</label>
                    <input 
                      type="text" 
                      value={projectForm.year} 
                      onChange={(e) => setProjectForm({ ...projectForm, year: e.target.value })} 
                      className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-4 py-2.5 text-sm text-white focus:outline-none focus:border-zinc-700" 
                      placeholder="e.g. 2026"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-zinc-400 uppercase mb-1.5">Location</label>
                    <input 
                      type="text" 
                      value={projectForm.location} 
                      onChange={(e) => setProjectForm({ ...projectForm, location: e.target.value })} 
                      className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-4 py-2.5 text-sm text-white focus:outline-none focus:border-zinc-700" 
                      placeholder="e.g. Phnom Penh, Cambodia"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-bold text-zinc-400 uppercase mb-1.5">Project Budget / Price</label>
                    <input 
                      type="text" 
                      value={projectForm.price} 
                      onChange={(e) => setProjectForm({ ...projectForm, price: e.target.value })} 
                      className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-4 py-2.5 text-sm text-white focus:outline-none focus:border-zinc-700" 
                      placeholder="e.g. $25,000"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-zinc-400 uppercase mb-1.5">Client</label>
                    <input 
                      type="text" 
                      value={projectForm.client} 
                      onChange={(e) => setProjectForm({ ...projectForm, client: e.target.value })} 
                      className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-4 py-2.5 text-sm text-white focus:outline-none focus:border-zinc-700" 
                      placeholder="e.g. Krohom Bookstore"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-zinc-400 uppercase mb-1.5">Project Scope</label>
                  <input 
                    type="text" 
                    value={projectForm.scope} 
                    onChange={(e) => setProjectForm({ ...projectForm, scope: e.target.value })} 
                    className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-4 py-2.5 text-sm text-white focus:outline-none focus:border-zinc-700" 
                    placeholder="e.g. Exterior & Interior Visualization"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-zinc-400 uppercase mb-1.5">Key Features (Comma separated)</label>
                  <input 
                    type="text" 
                    value={projectForm.features} 
                    onChange={(e) => setProjectForm({ ...projectForm, features: e.target.value })} 
                    className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-4 py-2.5 text-sm text-white focus:outline-none focus:border-zinc-700" 
                    placeholder="Sustainable design, Natural lighting, Community areas"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-zinc-400 uppercase mb-1.5">Challenges (Comma separated)</label>
                  <input 
                    type="text" 
                    value={projectForm.challenges} 
                    onChange={(e) => setProjectForm({ ...projectForm, challenges: e.target.value })} 
                    className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-4 py-2.5 text-sm text-white focus:outline-none focus:border-zinc-700" 
                    placeholder="Optimizing natural light, Narrow land size"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-zinc-400 uppercase mb-1.5">Solutions (Comma separated)</label>
                  <input 
                    type="text" 
                    value={projectForm.solutions} 
                    onChange={(e) => setProjectForm({ ...projectForm, solutions: e.target.value })} 
                    className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-4 py-2.5 text-sm text-white focus:outline-none focus:border-zinc-700" 
                    placeholder="Open plan layout, Custom skylights"
                  />
                </div>

                <div className="flex items-center gap-3 bg-zinc-950 p-3.5 rounded-xl border border-zinc-850">
                  <input 
                    type="checkbox" 
                    id="is_featured"
                    checked={projectForm.is_featured} 
                    onChange={(e) => setProjectForm({ ...projectForm, is_featured: e.target.checked })} 
                    className="w-4 h-4 accent-primary rounded bg-zinc-900 border-zinc-800"
                  />
                  <label htmlFor="is_featured" className="text-xs font-bold text-zinc-300 uppercase cursor-pointer select-none">
                    Feature on Front Page Showcase
                  </label>
                </div>

                <div>
                  <label className="block text-xs font-bold text-zinc-400 uppercase mb-1.5">Behance Project URL (Optional)</label>
                  <input 
                    type="url" 
                    value={projectForm.behance_url} 
                    onChange={(e) => setProjectForm({ ...projectForm, behance_url: e.target.value })} 
                    className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-4 py-2.5 text-sm text-white focus:outline-none focus:border-zinc-700" 
                    placeholder="https://www.behance.net/gallery/..."
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-zinc-400 uppercase mb-1.5">Description</label>
                  <textarea 
                    rows={3} 
                    value={projectForm.description} 
                    onChange={(e) => setProjectForm({ ...projectForm, description: e.target.value })} 
                    className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-4 py-2.5 text-sm text-white focus:outline-none focus:border-zinc-700 resize-none" 
                    placeholder="Narrative detail block about the architectural style..."
                  />
                </div>
              </div>

              <div className="flex gap-3 justify-end pt-2">
                <Button type="button" variant="ghost" onClick={() => setShowProjectModal(false)} className="text-zinc-400 hover:text-white">
                  Cancel
                </Button>
                <Button type="submit" className="bg-primary text-black font-bold px-6" style={{ backgroundColor: '#9ACD32', color: '#000' }}>
                  {editingProject ? "Save Showcase" : "Publish Showcase"}
                </Button>
              </div>
            </form>
          </div>
        )}

        {/* 2B. IMPORT OLDER BEHANCE URLS MODAL */}
        {showBehanceImportModal && (() => {
          const lineCount = behanceImportUrlsText
            .split(/\r?\n/)
            .map((l) => l.trim())
            .filter(Boolean).length

          return (
            <div className="fixed inset-0 bg-black/80 backdrop-blur-md flex items-center justify-center z-50 p-4">
              <form onSubmit={handleImportBehanceUrls} className="bg-zinc-900 border border-zinc-800 p-8 rounded-3xl max-w-lg w-full max-h-[90vh] overflow-y-auto space-y-5 animate-in fade-in zoom-in-95 duration-150 custom-scrollbar text-zinc-350">
                <div>
                  <h3 className="text-xl font-bold text-white">Import Older Behance Projects</h3>
                  <p className="text-xs text-zinc-400 mt-1">
                    Paste up to {MAX_BEHANCE_IMPORT_URLS} Behance gallery URLs per batch (one per line). Existing projects are skipped automatically and never overwritten.
                  </p>
                </div>

                <div className="space-y-4">
                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label className="block text-xs font-bold text-zinc-400 uppercase">Behance Gallery URLs</label>
                      <span className={`text-xs font-mono ${lineCount > MAX_BEHANCE_IMPORT_URLS ? 'text-amber-400' : 'text-zinc-500'}`}>
                        {lineCount} / {MAX_BEHANCE_IMPORT_URLS} URLs
                      </span>
                    </div>
                    <textarea
                      rows={7}
                      required
                      value={behanceImportUrlsText}
                      onChange={(e) => setBehanceImportUrlsText(e.target.value)}
                      className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-4 py-3 text-xs text-white focus:outline-none focus:border-zinc-700 font-mono resize-y"
                      placeholder={"https://www.behance.net/gallery/259926371/BLACKFRAME-CABIN\nhttps://www.behance.net/gallery/259100919/Madam-Aesthetic-Salon"}
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-zinc-400 uppercase mb-1.5">Default Year (Optional)</label>
                    <input
                      type="text"
                      value={behanceImportYear}
                      onChange={(e) => setBehanceImportYear(e.target.value)}
                      className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-4 py-2.5 text-sm text-white focus:outline-none focus:border-zinc-700"
                      placeholder="e.g. 2024"
                    />
                  </div>
                </div>

                <div className="flex gap-3 justify-end pt-2">
                  <Button
                    type="button"
                    variant="ghost"
                    disabled={isImportingBehanceUrls}
                    onClick={() => setShowBehanceImportModal(false)}
                    className="text-zinc-400 hover:text-white"
                  >
                    Cancel
                  </Button>
                  <Button
                    type="submit"
                    disabled={isImportingBehanceUrls}
                    className="bg-primary text-black font-bold px-6 flex items-center gap-2"
                    style={{ backgroundColor: '#9ACD32', color: '#000' }}
                  >
                    {isImportingBehanceUrls && <Loader2 className="w-4 h-4 animate-spin" />}
                    {isImportingBehanceUrls ? "Importing..." : "Import Projects"}
                  </Button>
                </div>
              </form>
            </div>
          )
        })()}

        {/* STUDENT WORK SHOWCASE MODAL */}
        {showStudentWorkModal && (
          <div className="fixed inset-0 bg-black/80 backdrop-blur-md flex items-center justify-center z-50 p-4">
            <form onSubmit={handleSaveStudentWork} className="bg-zinc-900 border border-zinc-800 p-8 rounded-3xl max-w-lg w-full max-h-[90vh] overflow-y-auto space-y-5 animate-in fade-in zoom-in-95 duration-150 custom-scrollbar text-zinc-350">
              <div>
                <h3 className="text-xl font-bold text-white">{editingStudentWork ? "Modify Student Showcase Post" : "Publish Student Showcase Post"}</h3>
                <p className="text-xs text-zinc-500 mt-1">Configure featured student rendering and parameters.</p>
              </div>

              <div className="space-y-4">
                <div>
                  <label className="block text-xs font-bold text-zinc-400 uppercase mb-1.5">Post Title</label>
                  <input 
                    type="text" 
                    required 
                    value={studentWorkForm.title} 
                    onChange={(e) => setStudentWorkForm({ ...studentWorkForm, title: e.target.value })} 
                    className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-4 py-2.5 text-sm text-white focus:outline-none focus:border-zinc-700" 
                    placeholder="e.g. John Doe's Sketchup Modern Villa"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-bold text-zinc-400 uppercase mb-1.5">Slug (URL string)</label>
                    <input 
                      type="text" 
                      required 
                      value={studentWorkForm.slug} 
                      onChange={(e) => setStudentWorkForm({ ...studentWorkForm, slug: e.target.value })} 
                      className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-4 py-2.5 text-sm text-white focus:outline-none focus:border-zinc-700 font-mono" 
                      placeholder="e.g. john-doe-modern-villa"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-zinc-400 uppercase mb-1.5">Architecture Field</label>
                    <select 
                      value={studentWorkForm.architecture_field} 
                      onChange={(e) => setStudentWorkForm({ ...studentWorkForm, architecture_field: e.target.value })} 
                      className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-4 py-2.5 text-sm text-white focus:outline-none focus:border-zinc-700"
                    >
                      <option>Residential</option>
                      <option>Commercial</option>
                      <option>Interior Design</option>
                      <option>Landscape</option>
                      <option>Sustainable Design</option>
                      <option>Urban Planning</option>
                      <option>Institutional</option>
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-bold text-zinc-400 uppercase mb-1.5">Link Student Profile</label>
                    <select
                      value={studentWorkForm.student_id}
                      onChange={(e) => {
                        const selectedId = e.target.value;
                        const foundProfile = profiles.find(p => p.id === selectedId);
                        setStudentWorkForm({
                          ...studentWorkForm,
                          student_id: selectedId,
                          student_name: foundProfile ? foundProfile.full_name : studentWorkForm.student_name
                        });
                      }}
                      className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-4 py-2.5 text-sm text-white focus:outline-none focus:border-zinc-700"
                    >
                      <option value="">-- Direct Manual Input (Unlinked) --</option>
                      {profiles.filter(p => p.role === 'student').map(p => (
                        <option key={p.id} value={p.id}>{p.full_name}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-zinc-400 uppercase mb-1.5">Student Display Name</label>
                    <input 
                      type="text" 
                      required 
                      value={studentWorkForm.student_name} 
                      onChange={(e) => setStudentWorkForm({ ...studentWorkForm, student_name: e.target.value })} 
                      className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-4 py-2.5 text-sm text-white focus:outline-none focus:border-zinc-700" 
                      placeholder="e.g. John Doe"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-zinc-400 uppercase mb-1.5">Cover Image URL</label>
                  <div className="space-y-3">
                    <div className="flex items-center gap-2">
                      <input 
                        type="text" 
                        required 
                        value={studentWorkForm.cover_image_url} 
                        onChange={(e) => setStudentWorkForm({ ...studentWorkForm, cover_image_url: e.target.value })} 
                        className="flex-grow bg-zinc-950 border border-zinc-800 rounded-xl px-4 py-2.5 text-sm text-white focus:outline-none focus:border-zinc-700" 
                        placeholder="https://images.unsplash.com/..."
                      />
                      <input
                        type="file"
                        accept="image/*"
                        onChange={handleStudentWorkImageUpload}
                        className="hidden"
                        id="studentwork-image-file"
                        disabled={uploadingStudentWorkImage}
                      />
                      <label
                        htmlFor="studentwork-image-file"
                        className={`bg-zinc-800 hover:bg-zinc-700 text-white text-xs font-semibold px-4 py-2.5 rounded-xl flex items-center justify-center cursor-pointer transition-colors border border-zinc-800 shrink-0 ${uploadingStudentWorkImage ? 'opacity-50 cursor-not-allowed' : ''}`}
                      >
                        {uploadingStudentWorkImage ? 'Uploading...' : 'Choose File'}
                      </label>
                    </div>
                    {studentWorkForm.cover_image_url && (
                      <div className="relative w-28 h-16 rounded overflow-hidden border border-zinc-800 bg-zinc-950">
                        <img 
                          src={getMediaUrl(studentWorkForm.cover_image_url)} 
                          onError={(e) => {
                            e.currentTarget.src = "/placeholder.svg"
                          }}
                          alt="Cover preview" 
                          className="w-full h-full object-cover"
                        />
                      </div>
                    )}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-zinc-400 uppercase mb-1.5">Gallery Images (URLs separated by comma)</label>
                  <div className="space-y-3">
                    <textarea 
                      rows={2} 
                      value={studentWorkForm.media_urls} 
                      onChange={(e) => setStudentWorkForm({ ...studentWorkForm, media_urls: e.target.value })} 
                      className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-4 py-2.5 text-sm text-white focus:outline-none focus:border-zinc-700 custom-scrollbar" 
                      placeholder="url1, url2, url3"
                    />
                    <div className="flex items-center gap-2">
                      <input
                        type="file"
                        multiple
                        accept="image/*"
                        onChange={handleStudentWorkGalleryUpload}
                        className="hidden"
                        id="studentwork-gallery-files"
                        disabled={uploadingStudentWorkGallery}
                      />
                      <label
                        htmlFor="studentwork-gallery-files"
                        className={`bg-zinc-800 hover:bg-zinc-700 text-white text-xs font-semibold px-4 py-2 rounded-xl flex items-center justify-center cursor-pointer transition-colors border border-zinc-800 shrink-0 ${uploadingStudentWorkGallery ? 'opacity-50 cursor-not-allowed' : ''}`}
                      >
                        {uploadingStudentWorkGallery ? 'Uploading...' : 'Upload to Gallery'}
                      </label>
                      <span className="text-[10px] text-zinc-500">Append multiple screenshot files.</span>
                    </div>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-zinc-400 uppercase mb-1.5">Software Stack (Comma separated)</label>
                  <input 
                    type="text" 
                    required 
                    value={studentWorkForm.software_used} 
                    onChange={(e) => setStudentWorkForm({ ...studentWorkForm, software_used: e.target.value })} 
                    className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-4 py-2.5 text-sm text-white focus:outline-none focus:border-zinc-700" 
                    placeholder="SketchUp, V-Ray, Photoshop"
                  />
                </div>

                <div className="flex items-center gap-3 bg-zinc-950 p-3.5 rounded-xl border border-zinc-850">
                  <input 
                    type="checkbox" 
                    id="is_studentwork_published"
                    checked={studentWorkForm.is_published} 
                    onChange={(e) => setStudentWorkForm({ ...studentWorkForm, is_published: e.target.checked })} 
                    className="w-4 h-4 accent-primary rounded bg-zinc-900 border-zinc-800"
                  />
                  <label htmlFor="is_studentwork_published" className="text-xs font-bold text-zinc-300 uppercase cursor-pointer select-none">
                    Publish immediately (Publicly visible)
                  </label>
                </div>

                <div>
                  <label className="block text-xs font-bold text-zinc-400 uppercase mb-1.5">Description / Concept</label>
                  <textarea 
                    rows={3} 
                    required 
                    value={studentWorkForm.description} 
                    onChange={(e) => setStudentWorkForm({ ...studentWorkForm, description: e.target.value })} 
                    className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-4 py-2.5 text-sm text-white focus:outline-none focus:border-zinc-700 resize-none" 
                    placeholder="Explain the architectural style, constraints, student choices..."
                  />
                </div>
              </div>

              <div className="flex gap-3 justify-end pt-2">
                <Button type="button" variant="ghost" onClick={() => setShowStudentWorkModal(false)} className="text-zinc-400 hover:text-white">
                  Cancel
                </Button>
                <Button type="submit" className="bg-primary text-black font-bold px-6" style={{ backgroundColor: '#9ACD32', color: '#000' }}>
                  {editingStudentWork ? "Save Post" : "Publish Post"}
                </Button>
              </div>
            </form>
          </div>
        )}

        {/* YOUTUBE VIDEO CMS MODAL */}
        {showVideoModal && (
          <div className="fixed inset-0 bg-black/80 backdrop-blur-md flex items-center justify-center z-50 p-4">
            <form onSubmit={handleSaveVideo} className="bg-zinc-900 border border-zinc-800 p-8 rounded-3xl max-w-lg w-full max-h-[90vh] overflow-y-auto space-y-5 animate-in fade-in zoom-in-95 duration-150 custom-scrollbar text-zinc-350">
              <div>
                <h3 className="text-xl font-bold text-white">
                  {editingVideo ? "Edit YouTube Video" : "Add YouTube Video"}
                </h3>
                <p className="text-xs text-zinc-500 mt-1">
                  Input YouTube video details and organize it with category filters.
                </p>
              </div>

              <div className="space-y-4">
                {!editingVideo && (
                  <div>
                    <label className="block text-xs font-bold text-zinc-400 uppercase mb-1.5">Paste YouTube Link / Video ID</label>
                    <div className="flex gap-2">
                      <input 
                        type="text" 
                        value={videoInputUrl} 
                        onChange={(e) => setVideoInputUrl(e.target.value)} 
                        className="flex-grow bg-zinc-950 border border-zinc-800 rounded-xl px-4 py-2.5 text-sm text-white focus:outline-none focus:border-zinc-700" 
                        placeholder="e.g. https://www.youtube.com/watch?v=ZiTuKjB1bP4 or ZiTuKjB1bP4"
                      />
                      <Button
                        type="button"
                        onClick={handleFetchVideoInfo}
                        disabled={isFetchingVideoInfo}
                        className="bg-zinc-800 hover:bg-zinc-700 text-white text-xs font-semibold px-4 rounded-xl border border-zinc-800 shrink-0"
                      >
                        {isFetchingVideoInfo ? "Fetching..." : "Fetch Info"}
                      </Button>
                    </div>
                  </div>
                )}

                <div>
                  <label className="block text-xs font-bold text-zinc-400 uppercase mb-1.5">YouTube Video ID (11 characters)</label>
                  <input 
                    type="text" 
                    required 
                    readOnly={!!editingVideo}
                    value={videoForm.video_id} 
                    onChange={(e) => setVideoForm({ ...videoForm, video_id: e.target.value })} 
                    className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-4 py-2.5 text-sm text-white focus:outline-none focus:border-zinc-700 font-mono disabled:opacity-50" 
                    placeholder="e.g. ZiTuKjB1bP4"
                    disabled={!!editingVideo}
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-zinc-400 uppercase mb-1.5">Video Title</label>
                  <input 
                    type="text" 
                    required 
                    value={videoForm.title} 
                    onChange={(e) => setVideoForm({ ...videoForm, title: e.target.value })} 
                    className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-4 py-2.5 text-sm text-white focus:outline-none focus:border-zinc-700" 
                    placeholder="Auto-filled or enter video title"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-bold text-zinc-400 uppercase mb-1.5">Category / Filter</label>
                    <select 
                      value={videoForm.category} 
                      onChange={(e) => setVideoForm({ ...videoForm, category: e.target.value })} 
                      className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-4 py-2.5 text-sm text-white focus:outline-none focus:border-zinc-700"
                    >
                      <option>Photoshop</option>
                      <option>D5 Render</option>
                      <option>Lumion</option>
                      <option>Enscape</option>
                      <option>Portfolio Tips</option>
                      <option>Other</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-zinc-400 uppercase mb-1.5">Publish Date</label>
                    <input 
                      type="datetime-local" 
                      value={videoForm.published_at ? videoForm.published_at.substring(0, 16) : ""} 
                      onChange={(e) => setVideoForm({ ...videoForm, published_at: e.target.value ? new Date(e.target.value).toISOString() : "" })} 
                      className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-4 py-2.5 text-sm text-white focus:outline-none focus:border-zinc-700"
                    />
                  </div>
                </div>

                <div className="flex items-center gap-3 bg-zinc-950 p-3.5 rounded-xl border border-zinc-850">
                  <input 
                    type="checkbox" 
                    id="is_featured_video"
                    checked={videoForm.is_featured} 
                    onChange={(e) => setVideoForm({ ...videoForm, is_featured: e.target.checked })} 
                    className="w-4 h-4 accent-primary rounded bg-zinc-900 border-zinc-800"
                  />
                  <label htmlFor="is_featured_video" className="text-xs font-bold text-zinc-300 uppercase cursor-pointer select-none">
                    Feature Video (Highlights on public page)
                  </label>
                </div>

                <div>
                  <label className="block text-xs font-bold text-zinc-400 uppercase mb-1.5">Description (Optional)</label>
                  <textarea 
                    rows={3} 
                    value={videoForm.description} 
                    onChange={(e) => setVideoForm({ ...videoForm, description: e.target.value })} 
                    className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-4 py-2.5 text-sm text-white focus:outline-none focus:border-zinc-700 resize-none" 
                    placeholder="Brief description of what is covered in this video..."
                  />
                </div>
              </div>

              <div className="flex gap-3 justify-end pt-2">
                <Button type="button" variant="ghost" onClick={() => setShowVideoModal(false)} className="text-zinc-400 hover:text-white">
                  Cancel
                </Button>
                <Button type="submit" className="bg-primary text-black font-bold px-6" style={{ backgroundColor: '#9ACD32', color: '#000' }}>
                  {editingVideo ? "Save Changes" : "Add Video"}
                </Button>
              </div>
            </form>
          </div>
        )}

        {/* 3. SYLLABUS LESSONS MANAGER MODAL */}
        {showSyllabusModal && activeSyllabusCourse && (() => {
          const courseLessons = lessons
            .filter(l => l.course_id === activeSyllabusCourse.course_id || l.course_id === activeSyllabusCourse.id)
            .sort((a, b) => (a.order_index || 0) - (b.order_index || 0))

          const maxIndex = courseLessons.reduce((max, l) => Math.max(max, Number(l.order_index) || 0), 0)
          const autoNextIndex = maxIndex + 1

          const indices = courseLessons.map(l => Number(l.order_index) || 1)
          const hasDuplicates = new Set(indices).size !== indices.length

          const handleAutoFixSequence = async () => {
            if (courseLessons.length === 0) return
            const res = await MySwal.fire({
              title: 'Auto-Fix Sequence Indices?',
              text: `This will re-number all ${courseLessons.length} lessons sequentially (1, 2, 3...) to eliminate duplicate index numbers.`,
              icon: 'question',
              showCancelButton: true,
              confirmButtonText: 'Yes, fix sequence',
              cancelButtonText: 'Cancel'
            })
            if (!res.isConfirmed) return

            try {
              MySwal.fire({ title: 'Re-indexing lessons...', text: 'Updating sequence order numbers...', allowOutsideClick: false, didOpen: () => MySwal.showLoading() })
              for (let i = 0; i < courseLessons.length; i++) {
                const les = courseLessons[i]
                const newIndex = i + 1
                await fetch('/api/admin/lessons', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({
                    lesson_id: les.lesson_id,
                    course_id: les.course_id || activeSyllabusCourse.course_id || activeSyllabusCourse.id,
                    title: les.title,
                    video_source_type: les.video_source_type || 'direct',
                    video_external_id: les.video_external_id || '',
                    duration_minutes: les.duration_minutes || 10,
                    order_index: newIndex,
                    downloadable_asset_url: les.downloadable_asset_url || '',
                    thumbnail_url: les.thumbnail_url || ''
                  })
                })
              }
              await MySwal.fire({ icon: 'success', title: 'Sequence Fixed!', text: 'All lessons have been re-indexed sequentially (1, 2, 3...).' })
              invalidateAll()
            } catch (err: any) {
              MySwal.fire({ icon: 'error', title: 'Error', text: `Failed to fix sequence: ${err.message}` })
            }
          }

          return (
            <div className="fixed inset-0 bg-black/85 backdrop-blur-md flex items-center justify-center z-40 p-4">
              <div className="bg-zinc-900 border border-zinc-800 p-8 rounded-3xl max-w-2xl w-full max-h-[85vh] overflow-y-auto space-y-6 animate-in fade-in zoom-in-95 duration-150 custom-scrollbar text-zinc-300">
                <div className="flex justify-between items-start border-b border-zinc-800 pb-4">
                  <div>
                    <h3 className="text-xl font-bold text-white flex items-center gap-2">
                      Syllabus Editor: {activeSyllabusCourse.title}
                    </h3>
                    <p className="text-xs text-zinc-500 mt-1">Manage, add, and re-order lessons modules in the curriculum.</p>
                  </div>
                  <div className="flex items-center gap-2">
                    {hasDuplicates && (
                      <Button
                        type="button"
                        onClick={handleAutoFixSequence}
                        variant="outline"
                        className="border-amber-500/40 bg-amber-500/10 text-amber-300 hover:bg-amber-500/20 text-xs px-3 font-semibold flex items-center gap-1.5"
                      >
                        <RefreshCw className="w-3.5 h-3.5" /> Auto-Fix Duplicates
                      </Button>
                    )}
                    <Button 
                      onClick={() => {
                        const targetId = activeSyllabusCourse.course_id || activeSyllabusCourse.id
                        if (targetId) {
                          router.push(`/admin/courses/${encodeURIComponent(targetId)}/lessons/new`)
                        }
                      }}
                      className="bg-primary text-black font-semibold flex items-center gap-1 text-xs px-4" 
                      style={{ backgroundColor: '#9ACD32', color: '#000' }}
                    >
                      <Plus className="w-3.5 h-3.5" /> Add Lesson
                    </Button>
                  </div>
                </div>

                {hasDuplicates && (
                  <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/25 text-amber-300 text-xs flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <AlertTriangle className="w-4 h-4 shrink-0 text-amber-400" />
                      <span>Duplicate sequence index numbers detected in this syllabus.</span>
                    </div>
                    <button
                      type="button"
                      onClick={handleAutoFixSequence}
                      className="underline font-bold text-amber-200 hover:text-white"
                    >
                      Auto Re-index Now
                    </button>
                  </div>
                )}

                <SyllabusDragList
                  courseId={activeSyllabusCourse.course_id || activeSyllabusCourse.id}
                  courseSlug={activeSyllabusCourse.slug}
                  lessons={courseLessons}
                  onEditLesson={(les) => {
                    const targetId = activeSyllabusCourse.course_id || activeSyllabusCourse.id
                    if (targetId && les.lesson_id) {
                      router.push(`/admin/courses/${encodeURIComponent(targetId)}/lessons/${encodeURIComponent(les.lesson_id)}/edit`)
                    }
                  }}
                  onDeleteLesson={(lessonId) => handleDeleteLesson(lessonId)}
                  onReorderSuccess={() => invalidateAll()}
                />

                <div className="pt-2 border-t border-zinc-800 flex justify-end">
                  <Button onClick={() => setShowSyllabusModal(false)} variant="outline" className="border-zinc-850 px-6">
                    Close Syllabus Editor
                  </Button>
                </div>
              </div>
            </div>
          )
        })()}

        {/* 4. LESSON FORM DIALOG (SUB-MODAL) */}
        {showLessonModal && (
          <div className="fixed inset-0 bg-black/90 backdrop-blur-sm flex items-center justify-center z-50 p-4">
            <form onSubmit={handleSaveLesson} className="bg-zinc-950 border border-zinc-850 p-6 rounded-2xl max-w-md w-full space-y-4 animate-in fade-in zoom-in-95 duration-150">
              <div>
                <h4 className="text-lg font-bold text-white">{editingLesson ? "Modify Lesson Module" : "Add Lesson Module"}</h4>
                <p className="text-xs text-zinc-500 mt-1">Specify title, video provider hash ID, and sequence indexes.</p>
              </div>

              <div className="space-y-3.5">
                <div>
                  <label className="block text-xs font-bold text-zinc-400 uppercase mb-1">Lesson Title</label>
                  <input 
                    type="text" 
                    required 
                    value={lessonForm.title} 
                    onChange={(e) => setLessonForm({ ...lessonForm, title: e.target.value })} 
                    className="w-full bg-zinc-900 border border-zinc-800 rounded-lg px-3.5 py-2 text-xs text-white focus:outline-none focus:border-zinc-700" 
                    placeholder="e.g. 1. Intro to D5 Workspace"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-zinc-400 uppercase mb-1">Video Source</label>
                  <select
                    value={lessonForm.source}
                    onChange={(e) => setLessonForm({ ...lessonForm, source: e.target.value })}
                    className="w-full bg-zinc-900 border border-zinc-800 rounded-lg px-3.5 py-2 text-xs text-white focus:outline-none focus:border-zinc-700"
                  >
                    <option value="direct">Direct MP4 URL</option>
                    <option value="bunny">Bunny Stream (video ID)</option>
                  </select>
                </div>

                <div>
                  {lessonForm.source === 'bunny' ? (
                    <>
                      <label className="block text-xs font-bold text-zinc-400 uppercase mb-1">Bunny Video ID</label>
                      <input
                        type="text"
                        required
                        value={lessonForm.video_url}
                        onChange={(e) => setLessonForm({ ...lessonForm, video_url: e.target.value })}
                        className="w-full bg-zinc-900 border border-zinc-800 rounded-lg px-3.5 py-2 text-xs text-white focus:outline-none focus:border-zinc-700 font-mono"
                        placeholder="e.g. 9f8c7e6d-1a2b-3c4d-5e6f-7a8b9c0d1e2f"
                      />
                      <p className="text-[10px] text-zinc-500 mt-1">The video GUID from your Bunny Stream library. Playback is signed server-side and expires after 2 hours.</p>
                    </>
                  ) : (
                    <>
                      <label className="block text-xs font-bold text-zinc-400 uppercase mb-1">Video URL (direct .mp4 link)</label>
                      <input
                        type="text"
                        required
                        value={lessonForm.video_url}
                        onChange={(e) => setLessonForm({ ...lessonForm, video_url: e.target.value })}
                        className="w-full bg-zinc-900 border border-zinc-800 rounded-lg px-3.5 py-2 text-xs text-white focus:outline-none focus:border-zinc-700 font-mono"
                        placeholder="https://your-cdn.com/lesson-01.mp4"
                      />
                      <p className="text-[10px] text-zinc-500 mt-1">Must be a direct video file URL (.mp4). YouTube/Vimeo page links will not play in the classroom player.</p>
                    </>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-zinc-400 uppercase mb-1">Duration (Seconds)</label>
                    <input 
                      type="number" 
                      required 
                      value={lessonForm.duration} 
                      onChange={(e) => setLessonForm({ ...lessonForm, duration: e.target.value })} 
                      className="w-full bg-zinc-900 border border-zinc-800 rounded-lg px-3.5 py-2 text-xs text-white focus:outline-none focus:border-zinc-700 font-mono" 
                      placeholder="600"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-zinc-400 uppercase mb-1">Sequence Order Index</label>
                    <input 
                      type="number" 
                      required 
                      value={lessonForm.index} 
                      onChange={(e) => setLessonForm({ ...lessonForm, index: e.target.value })} 
                      className="w-full bg-zinc-900 border border-zinc-800 rounded-lg px-3.5 py-2 text-xs text-white focus:outline-none focus:border-zinc-700 font-mono" 
                      placeholder="1"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-zinc-400 uppercase mb-1.5">Module Cover Image (Thumbnail)</label>
                  <div className="space-y-2">
                    <div className="flex items-center gap-2">
                      <input 
                        type="text" 
                        value={lessonForm.thumbnail_url} 
                        onChange={(e) => setLessonForm({ ...lessonForm, thumbnail_url: e.target.value })} 
                        className="flex-grow bg-zinc-900 border border-zinc-800 rounded-lg px-3.5 py-2 text-xs text-white focus:outline-none focus:border-zinc-700 font-mono text-[10px]" 
                        placeholder="e.g. /assets/images/... or https://..."
                      />
                      <input
                        type="file"
                        accept="image/*"
                        onChange={handleLessonThumbnailUpload}
                        className="hidden"
                        id="lesson-thumbnail-file"
                        disabled={uploadingLessonThumbnail}
                      />
                      <label
                        htmlFor="lesson-thumbnail-file"
                        className={`bg-zinc-800 hover:bg-zinc-700 text-white text-xs font-semibold px-4 py-2 rounded-xl flex items-center justify-center cursor-pointer transition-colors border border-zinc-800 shrink-0 ${uploadingLessonThumbnail ? 'opacity-50 cursor-not-allowed' : ''}`}
                      >
                        {uploadingLessonThumbnail ? 'Uploading...' : 'Choose Image'}
                      </label>
                    </div>
                    {lessonForm.thumbnail_url && (
                      <div className="w-28 aspect-video rounded-lg overflow-hidden border border-zinc-800 bg-zinc-900 relative">
                        <img src={getMediaUrl(lessonForm.thumbnail_url)} alt="Thumbnail Preview" className="w-full h-full object-cover" />
                      </div>
                    )}
                    <p className="text-[10px] text-zinc-500">Provide an image URL or upload directly. This cover image appears in the course modules list and classroom video player.</p>
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-2">
                    <label className="block text-xs font-bold text-zinc-400 uppercase">
                      Lesson Attachments & Google Drive Links
                    </label>
                    <button
                      type="button"
                      onClick={() => setResourceItems(prev => [...prev, { url: "", desc: "" }])}
                      className="text-[11px] text-[#9ACD32] hover:underline flex items-center gap-1 font-semibold"
                    >
                      <Plus className="w-3.5 h-3.5" /> Add Another Link
                    </button>
                  </div>

                  <div className="space-y-3 max-h-[220px] overflow-y-auto pr-1 custom-scrollbar">
                    {resourceItems.map((resItem, rIdx) => {
                      const isDrive = resItem.url.includes('drive.google.com') || resItem.url.includes('docs.google.com')
                      const isTelegram = resItem.url.includes('t.me') || resItem.url.includes('telegram')

                      return (
                        <div key={rIdx} className="p-3 bg-zinc-950 rounded-xl border border-zinc-850 space-y-2 relative">
                          <div className="flex items-center justify-between">
                            <span className="text-[10px] font-bold text-zinc-400 uppercase font-mono flex items-center gap-1.5">
                              Attachment #{rIdx + 1}
                              {isDrive && <span className="text-blue-400 font-normal">&bull; Google Drive</span>}
                              {isTelegram && <span className="text-[#229ED9] font-normal">&bull; Telegram</span>}
                            </span>
                            {resourceItems.length > 1 && (
                              <button
                                type="button"
                                onClick={() => setResourceItems(prev => prev.filter((_, i) => i !== rIdx))}
                                className="text-red-400 hover:text-red-300 text-xs p-1"
                                title="Remove link"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>

                          <div className="flex items-center gap-2">
                            <input 
                              type="text" 
                              value={resItem.url} 
                              onChange={(e) => {
                                const newItems = [...resourceItems]
                                newItems[rIdx].url = e.target.value
                                setResourceItems(newItems)
                              }} 
                              className="flex-grow bg-zinc-900 border border-zinc-800 rounded-lg px-3.5 py-2 text-xs text-white focus:outline-none focus:border-zinc-700 font-mono text-[10px]" 
                              placeholder="Link: https://drive.google.com/drive/folders/... or file URL"
                            />
                            {rIdx === 0 && (
                              <>
                                <input
                                  type="file"
                                  onChange={handleLessonAssetUpload}
                                  className="hidden"
                                  id="lesson-asset-file"
                                  disabled={uploadingLessonAsset}
                                />
                                <label
                                  htmlFor="lesson-asset-file"
                                  className={`bg-zinc-800 hover:bg-zinc-700 text-white text-xs font-semibold px-3 py-2 rounded-lg flex items-center justify-center cursor-pointer transition-colors border border-zinc-800 shrink-0 ${uploadingLessonAsset ? 'opacity-50 cursor-not-allowed' : ''}`}
                                >
                                  {uploadingLessonAsset ? 'Uploading...' : 'Upload'}
                                </label>
                              </>
                            )}
                          </div>

                          <div>
                            <input
                              type="text"
                              value={resItem.desc}
                              onChange={(e) => {
                                const newItems = [...resourceItems]
                                newItems[rIdx].desc = e.target.value
                                setResourceItems(newItems)
                              }}
                              className="w-full bg-zinc-900 border border-zinc-800 rounded-lg px-3 py-1.5 text-xs text-white focus:outline-none focus:border-zinc-700"
                              placeholder="Material Name / Description (e.g. 3D Models, PDF Guide, etc.)"
                            />
                          </div>
                        </div>
                      )
                    })}
                  </div>
                  <p className="text-[10px] text-zinc-500 mt-1.5">Add multiple links (e.g., 1 Google Drive for 3D Models, 1 link for PDF documentation, 1 link for HDRI textures).</p>
                </div>
              </div>

              <div className="flex gap-3 justify-end pt-1">
                <Button type="button" variant="ghost" onClick={() => setShowLessonModal(false)} className="text-zinc-500 hover:text-white text-xs">
                  Cancel
                </Button>
                <Button type="submit" className="bg-primary text-black font-bold text-xs px-5" style={{ backgroundColor: '#9ACD32', color: '#000' }}>
                  {editingLesson ? "Save Lesson" : "Add Lesson"}
                </Button>
              </div>
            </form>
          </div>
        )}
        {/* CREATE / EDIT MODULE MODAL */}
        {showModuleModal && (
          <div className="fixed inset-0 bg-black/80 backdrop-blur-md flex items-center justify-center z-50 p-4">
            <form onSubmit={handleSaveModule} className="bg-zinc-900 border border-zinc-800 p-8 rounded-3xl max-w-lg w-full space-y-5 text-zinc-300">
              <h3 className="text-xl font-bold text-white">
                {editingModuleId ? "Edit Module" : "Create New Module"}
              </h3>

              <div className="space-y-4">
                <div>
                  <label className="block text-xs font-bold text-zinc-400 uppercase mb-1.5">Module Title</label>
                  <input
                    type="text"
                    required
                    value={moduleForm.title}
                    onChange={(e) => setModuleForm({ ...moduleForm, title: e.target.value })}
                    className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-4 py-2.5 text-sm text-white focus:outline-none focus:border-zinc-700"
                    placeholder="e.g. 04. Material Fundamentals"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-zinc-400 uppercase mb-1.5">Order Index</label>
                  <input
                    type="number"
                    required
                    value={moduleForm.order_index}
                    onChange={(e) => setModuleForm({ ...moduleForm, order_index: parseInt(e.target.value) || 1 })}
                    className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-4 py-2.5 text-sm text-white focus:outline-none focus:border-zinc-700 font-mono"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-zinc-400 uppercase mb-1.5">Cover Image (URL or Upload File)</label>
                  <div className="flex gap-2 items-center">
                    <input
                      type="text"
                      value={moduleForm.cover_image_url}
                      onChange={(e) => setModuleForm({ ...moduleForm, cover_image_url: e.target.value })}
                      className="flex-1 bg-zinc-950 border border-zinc-800 rounded-xl px-4 py-2.5 text-sm text-white focus:outline-none focus:border-zinc-700"
                      placeholder="https://... or /assets/images/D5_class_img/M4.jpg"
                    />
                    <label className={`bg-zinc-800 hover:bg-zinc-700 text-white text-xs font-semibold px-4 py-2.5 rounded-xl flex items-center justify-center gap-1.5 cursor-pointer transition-colors border border-zinc-800 h-full ${uploadingModuleCover ? 'opacity-50 cursor-not-allowed' : ''}`}>
                      <input
                        type="file"
                        accept="image/*"
                        onChange={handleModuleCoverUpload}
                        disabled={uploadingModuleCover}
                        className="hidden"
                      />
                      {uploadingModuleCover ? (
                        <>
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          <span>Uploading...</span>
                        </>
                      ) : (
                        <>
                          <Upload className="w-3.5 h-3.5" />
                          <span>Choose File</span>
                        </>
                      )}
                    </label>
                  </div>
                  {moduleForm.cover_image_url && (
                    <div className="mt-2 relative w-full h-32 rounded-xl overflow-hidden border border-zinc-800 bg-zinc-950">
                      <img
                        src={getMediaUrl(moduleForm.cover_image_url)}
                        alt="Module Cover Preview"
                        className="w-full h-full object-cover"
                        onError={(e) => {
                          (e.target as HTMLElement).style.display = 'none'
                        }}
                      />
                    </div>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-bold text-zinc-400 uppercase mb-1.5">Description (Optional)</label>
                  <textarea
                    rows={3}
                    value={moduleForm.description}
                    onChange={(e) => setModuleForm({ ...moduleForm, description: e.target.value })}
                    className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-4 py-2.5 text-sm text-white focus:outline-none focus:border-zinc-700 resize-none"
                    placeholder="Brief summary of what this module covers..."
                  />
                </div>
              </div>

              <div className="flex gap-3 justify-end pt-2">
                <Button type="button" variant="ghost" onClick={() => setShowModuleModal(false)} className="text-zinc-400 hover:text-white">
                  Cancel
                </Button>
                <Button type="submit" disabled={savingModule} className="bg-[#9ACD32] text-black font-bold px-6">
                  {savingModule ? "Saving..." : (editingModuleId ? "Update Module" : "Create Module")}
                </Button>
              </div>
            </form>
          </div>
        )}

        {/* ASSIGN LESSONS TO MODULE MODAL */}
        {targetAssignModule && (() => {
          const sortedLessons = [...modulesTabLessons].sort((a: any, b: any) => (a.order_index || 0) - (b.order_index || 0))
          return (
            <div className="fixed inset-0 bg-black/80 backdrop-blur-md flex items-center justify-center z-50 p-4">
              <form onSubmit={handleSaveAssignLessons} className="bg-zinc-900 border border-zinc-800 p-8 rounded-3xl max-w-lg w-full max-h-[85vh] overflow-y-auto space-y-5 text-zinc-300 custom-scrollbar">
                <div>
                  <h3 className="text-xl font-bold text-white">Assign Lessons to Module</h3>
                  <p className="text-xs text-zinc-400 mt-1">
                    Module: <span className="text-[#9ACD32] font-semibold">{targetAssignModule.title}</span>
                  </p>
                </div>

                <div className="space-y-2 max-h-[300px] overflow-y-auto pr-1 custom-scrollbar border border-zinc-800 p-3 rounded-xl bg-zinc-950">
                  {sortedLessons.length === 0 ? (
                    <p className="text-xs text-zinc-500 italic p-2 text-center">No syllabus lessons found for this course.</p>
                  ) : (
                    sortedLessons.map((les: any) => {
                    const isChecked = assignLessonIds.includes(les.lesson_id)
                    return (
                      <label
                        key={les.lesson_id}
                        className="flex items-center gap-3 p-2.5 rounded-lg border border-zinc-850 hover:bg-zinc-900/50 cursor-pointer select-none transition-colors"
                      >
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={(e) => {
                            if (e.target.checked) {
                              setAssignLessonIds((prev) => [...prev, les.lesson_id])
                            } else {
                              setAssignLessonIds((prev) => prev.filter((id) => id !== les.lesson_id))
                            }
                          }}
                          className="w-4 h-4 accent-[#9ACD32] rounded bg-zinc-900 border-zinc-800"
                        />
                        <div className="min-w-0 flex-grow">
                          <p className="text-xs font-semibold text-white truncate">{les.title}</p>
                          <p className="text-[10px] text-zinc-500 font-mono">Index: #{les.order_index || 1} • {les.duration_minutes || 10}m</p>
                        </div>
                      </label>
                    )
                  })
                )}
              </div>

              <div className="flex items-center justify-between pt-2 border-t border-zinc-850">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={handleResetAssignLessons}
                  className="border-zinc-800 text-xs text-zinc-400 hover:text-white hover:border-zinc-700"
                >
                  Reset to Saved
                </Button>
                <div className="flex gap-2">
                  <Button type="button" variant="ghost" onClick={handleCloseAssignModal} className="text-zinc-400 hover:text-white">
                    Cancel
                  </Button>
                  <Button type="submit" disabled={savingAssign} className="bg-[#9ACD32] text-black font-bold px-6">
                    {savingAssign ? "Saving..." : "Save Lesson Assignments"}
                  </Button>
                </div>
              </div>
            </form>
          </div>
        )})}
          </div>

        </div>
      </div>

      <Footer />
    </main>
  )
}

