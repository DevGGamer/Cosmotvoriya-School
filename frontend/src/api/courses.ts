import api from "@/api";
import type { AxiosProgressEvent } from "axios";

// ── Types ──
export interface CourseLesson {
  id: string;
  title: string;
  type: "VIDEO" | "PRACTICE";
  durationSec: number | null;
  storyVideoKey?: string | null;
  videoKey?: string | null;
  storyNote?: string | null;
  teachingNote?: string | null;
  hasVideo?: boolean;
  completed?: boolean;
  materials?: { id: string; title: string }[];
}
export interface CourseModule {
  id: string;
  title: string;
  skills: string[];
  lessons: CourseLesson[];
}
export interface CourseStructure {
  id: string;
  slug: string;
  title: string;
  description: string;
  status: string;
  reviewNote: string | null;
  submittedAt: string | null;
  ageRange: string | null;
  difficulty: string | null;
  durationText: string | null;
  icon: string | null;
  colorFrom: string | null;
  colorTo: string | null;
  planetType?: string | null;
  isFeatured: boolean;
  rating: number | null;
  skillsGained: { category: string; items: string[] }[];
  outcomes: string[];
  projectsShowcase: { title: string; description: string }[];
  instructorsShowcase: { name: string; role: string; experience?: string }[];
  price: number | null;
  salesPitch: string | null;
  internalNotes: string | null;
  lessonPlanKey: string | null;
  skills: string[];
  modules: CourseModule[];
}

// ── Admin/methodologist CRUD ──
export const listCoursesAdmin = () => api.get("/api/courses").then((r) => r.data);
export const getCourse = (id: string) => api.get<CourseStructure>(`/api/courses/${id}`).then((r) => r.data);
export const createCourse = (data: Record<string, unknown>) =>
  api.post("/api/courses", data).then((r) => r.data);
export const updateCourse = (id: string, data: Record<string, unknown>) =>
  api.put(`/api/courses/${id}`, data).then((r) => r.data);
export const deleteCourse = (id: string) => api.delete(`/api/courses/${id}`).then((r) => r.data);

export const addModule = (courseId: string, data: { title: string; skills?: string[] }) =>
  api.post(`/api/courses/${courseId}/modules`, data).then((r) => r.data);
export const updateModule = (id: string, data: { title: string; skills?: string[] }) =>
  api.put(`/api/modules/${id}`, data).then((r) => r.data);
export const deleteModule = (id: string) => api.delete(`/api/modules/${id}`).then((r) => r.data);
export const reorderModules = (courseId: string, ids: string[]) =>
  api.post(`/api/courses/${courseId}/modules/reorder`, { ids }).then((r) => r.data);
export const reorderLessons = (moduleId: string, ids: string[]) =>
  api.post(`/api/modules/${moduleId}/lessons/reorder`, { ids }).then((r) => r.data);

export const addLesson = (moduleId: string, data: { title: string; type?: string }) =>
  api.post(`/api/modules/${moduleId}/lessons`, data).then((r) => r.data);
export const updateLesson = (
  id: string,
  data: { title: string; type?: string; storyNote?: string | null; teachingNote?: string | null },
) =>
  api.put(`/api/lessons/${id}`, data).then((r) => r.data);
export const deleteLesson = (id: string) => api.delete(`/api/lessons/${id}`).then((r) => r.data);

// ── Teacher's guide of a lesson (Markdown) ──
export const LESSON_GUIDE_MAX = 200_000;
export interface GuideFile {
  id: string;
  name: string;
  size: number;
  isImage: boolean;
  /** Downloads the file. */
  url: string | null;
  /** Shows a picture in the page; null for other files. */
  viewUrl: string | null;
}
export interface LessonGuide {
  id: string;
  title: string;
  courseId: string;
  courseTitle: string;
  moduleTitle: string;
  moduleIndex: number;
  index: number;
  total: number;
  prev: { id: string; title: string } | null;
  next: { id: string; title: string } | null;
  storyNote: string | null;
  teachingNote: string | null;
  homework: { id: string; title: string; description: string; checkType: "AUTO" | "TEACHER"; maxGrade: number } | null;
  content: string;
  files: GuideFile[];
  updatedAt: string | null;
}
export const getLessonGuide = (lessonId: string) =>
  api.get<LessonGuide>(`/api/lessons/${lessonId}/guide`).then((r) => r.data);
export const addGuideFile = (lessonId: string, file: File, onUploadProgress?: (e: AxiosProgressEvent) => void) => {
  const fd = new FormData();
  fd.append("file", file);
  return api
    .post<GuideFile>(`/api/lessons/${lessonId}/guide/files`, fd, { onUploadProgress, timeout: 0 })
    .then((r) => r.data);
};
export const removeGuideFile = (fileId: string) => api.delete(`/api/lessons/guide-files/${fileId}`).then((r) => r.data);
export const saveLessonGuide = (lessonId: string, content: string) =>
  api
    .put<{ content: string; updatedAt: string | null }>(`/api/lessons/${lessonId}/guide`, { content })
    .then((r) => r.data);

export const uploadLessonVideo = (
  lessonId: string,
  file: File,
  kind: "story" | "teaching" = "teaching",
  onProgress?: (e: AxiosProgressEvent) => void,
) => {
  const fd = new FormData();
  fd.append("file", file);
  return api
    .post(`/api/lessons/${lessonId}/video?kind=${kind}`, fd, { onUploadProgress: onProgress })
    .then((r) => r.data);
};

/** Game-map roadmap for a student (modules + lessons with state). */
export const getCourseRoadmap = (courseId: string) =>
  api.get(`/api/courses/${courseId}/roadmap`).then((r) => r.data);

export const uploadLessonPlan = (courseId: string, file: File) => {
  const fd = new FormData();
  fd.append("file", file);
  return api.post(`/api/courses/${courseId}/lesson-plan`, fd).then((r) => r.data);
};

// ── Sales (manager) ──
export const getSalesView = (id: string) => api.get(`/api/courses/${id}/sales`).then((r) => r.data);
export const getLessonPlanUrl = (id: string) =>
  api.get<{ url: string }>(`/api/courses/${id}/lesson-plan`).then((r) => r.data);

// ── Student ──
export const myCourses = () => api.get("/api/me/courses").then((r) => r.data);
export const getLesson = (id: string) => api.get(`/api/lessons/${id}`).then((r) => r.data);
export const completeLesson = (id: string) => api.post(`/api/lessons/${id}/complete`).then((r) => r.data);

// ── Assignments ──
export const listCourseAssignments = (courseId: string) =>
  api.get(`/api/courses/${courseId}/assignments`).then((r) => r.data);
export const getAssignment = (id: string) => api.get(`/api/assignments/${id}`).then((r) => r.data);
export const createAssignment = (data: Record<string, unknown>) =>
  api.post("/api/assignments", data).then((r) => r.data);
export const updateAssignment = (id: string, data: Record<string, unknown>) =>
  api.put(`/api/assignments/${id}`, data).then((r) => r.data);
export const deleteAssignment = (id: string) => api.delete(`/api/assignments/${id}`).then((r) => r.data);
export const submitAssignment = (
  id: string,
  data: { codeContent?: string; comment?: string; answers?: number[]; files?: File[] },
  onUploadProgress?: (e: AxiosProgressEvent) => void,
) => {
  if (data.files?.length) {
    const fd = new FormData();
    data.files.forEach((f) => fd.append("files", f));
    if (data.codeContent) fd.append("codeContent", data.codeContent);
    if (data.comment) fd.append("comment", data.comment);
    // Big archives: no request timeout, progress for the bar.
    return api.post(`/api/assignments/${id}/submit`, fd, { timeout: 0, onUploadProgress }).then((r) => r.data);
  }
  const { files: _f, ...rest } = data;
  return api.post(`/api/assignments/${id}/submit`, rest).then((r) => r.data);
};

// Methodologist: task materials — several files (archive, pictures, unitypackage, starter code).
export interface AssignmentFile {
  id: string;
  name: string;
  /** Bytes; 0 when unknown (files moved over from the old single attachment). */
  size: number;
  url: string | null;
}
export const addAssignmentFile = (
  assignmentId: string,
  file: File,
  onUploadProgress?: (e: AxiosProgressEvent) => void,
) => {
  const fd = new FormData();
  fd.append("file", file);
  return api
    .post<AssignmentFile>(`/api/assignments/${assignmentId}/files`, fd, { onUploadProgress, timeout: 0 })
    .then((r) => r.data);
};
export const removeAssignmentFile = (fileId: string) =>
  api.delete(`/api/assignments/files/${fileId}`).then((r) => r.data);

// Builder: play back the uploaded lesson videos.
export const getLessonVideoUrls = (lessonId: string) =>
  api.get<{ story: string | null; teaching: string | null }>(`/api/lessons/${lessonId}/videos`).then((r) => r.data);

// ── Teacher review ──
export const listReviewSubmissions = () => api.get("/api/submissions/review").then((r) => r.data);
export const gradeSubmission = (
  id: string,
  data: { grade: number; comments?: { type: string; text: string }[] },
) => api.post(`/api/submissions/${id}/feedback`, data).then((r) => r.data);

/** Teacher: send the work back for rework with a note (status RETURNED). */
export const returnSubmission = (id: string, note: string) =>
  api.post(`/api/submissions/${id}/return`, { note }).then((r) => r.data);

/** A file the reviewer attached to the check (screenshot with marks, corrected file). */
export interface ReviewFile {
  id: string;
  fileName: string;
  mime: string;
  createdAt: string;
  url: string | null;
}
export const addReviewFile = (submissionId: string, file: File) => {
  const fd = new FormData();
  fd.append("file", file);
  return api.post<ReviewFile>(`/api/submissions/${submissionId}/review-files`, fd).then((r) => r.data);
};
export const deleteReviewFile = (fileId: string) =>
  api.delete(`/api/submissions/review-files/${fileId}`).then((r) => r.data);

// ── Согласование публикации (методист → админ) ──
export const getCourseReadiness = (id: string) =>
  api.get<{ problems: string[] }>(`/api/courses/${id}/readiness`).then((r) => r.data.problems);
export const submitCourseForReview = (id: string) => api.post(`/api/courses/${id}/submit`).then((r) => r.data);
export const publishCourse = (id: string) => api.post(`/api/courses/${id}/publish`).then((r) => r.data);
export const returnCourse = (id: string, note: string) =>
  api.post(`/api/courses/${id}/return`, { note }).then((r) => r.data);
