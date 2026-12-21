import api from "@/api";

export interface TeacherStudentCourse {
  courseId: string;
  title: string;
  icon: string | null;
  access: "TRIAL" | "FULL";
  totalLessons: number;
  completedLessons: number;
  progress: number;
}
export interface TeacherStudent {
  id: string;
  name: string;
  surname: string;
  courses: TeacherStudentCourse[];
  overall: number;
}

export const fetchTeacherStudents = () =>
  api.get<TeacherStudent[]>("/api/me/teacher-students").then((r) => r.data);
