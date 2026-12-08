export interface DemoLanguage {
  code: string;
  /** Tên viết bằng chính ngôn ngữ đó nên không dịch. */
  name: string;
  /** Câu phụ đề mẫu của bài demo. */
  subtitle: string;
  original?: boolean;
}

/** Thứ tự trong menu chọn giọng của video demo; phần tử đầu là bản gốc. */
export const DEMO_LANGUAGES: ReadonlyArray<DemoLanguage> = [
  { code: 'en', name: 'English', subtitle: 'Remote work is about trusting your team', original: true },
  { code: 'vi', name: 'Tiếng Việt', subtitle: 'Làm việc từ xa bắt đầu từ việc tin tưởng đội nhóm' },
  { code: 'ja', name: '日本語', subtitle: 'リモートワークはチームを信頼することから始まります' },
  { code: 'es', name: 'Español', subtitle: 'Trabajar en remoto empieza por confiar en tu equipo' },
  { code: 'zh', name: '中文', subtitle: '远程工作从信任你的团队开始' },
];

/** Các lần chọn giọng trong kịch bản: [chỉ mục được chọn, chỉ mục đang chọn trước đó]. Kết thúc ở Tiếng Việt. */
export const DEMO_PICKS: ReadonlyArray<readonly [number, number]> = [
  [1, 0],
  [2, 1],
  [3, 2],
  [1, 3],
];

/** Khóa được chọn ở bước 1 (chỉ mục trong danh sách thẻ của demo). */
export const DEMO_PICKED_INDEX = 3;

export const DEMO_START_SECONDS = 42;
export const DEMO_JUMP_SECONDS = 135;
export const DEMO_TOTAL_SECONDS = 510;

/** Phụ đề tiếng Việt hiện sau khi tua tới mốc 02:15. */
export const DEMO_JUMP_SUBTITLE = 'Viết việc ra văn bản để cả nhóm không phải họp liên tục';

export interface DemoCourse {
  title: string;
  instructor: string;
  level: 'BEGINNER' | 'INTERMEDIATE' | 'ADVANCED';
  /** Giá sau ưu đãi (VND); 0 là miễn phí. */
  price: number;
  rating: number;
  thumbnail: string;
}

/** 9 khóa đầu của danh mục công khai trên production (GET /api/v1/courses, chụp ngày 05/12/2026), giữ đúng thứ tự,
 * tên, giảng viên, giá và điểm đánh giá. Khóa thứ 4 (Running Remote Design Sprints) là khóa được chọn trong demo. */
export const DEMO_COURSES: ReadonlyArray<DemoCourse> = [
  { title: 'Firebase Authentication and Firestore Crash Course', instructor: 'The Net Ninja', level: 'BEGINNER', price: 149000, rating: 4.54, thumbnail: 'https://i.ytimg.com/vi/sXLpkGHbKRY/mqdefault.jpg' },
  { title: 'Power Pivot and DAX', instructor: 'Leila Gharani', level: 'INTERMEDIATE', price: 199000, rating: 4.22, thumbnail: 'https://i.ytimg.com/vi/8HakuTeijGI/mqdefault.jpg' },
  { title: 'MERN Stack CRUD Application', instructor: 'Code With Arjun', level: 'INTERMEDIATE', price: 199000, rating: 4.27, thumbnail: 'https://i.ytimg.com/vi/1b9Ijrg2PpI/mqdefault.jpg' },
  { title: 'Running Remote Design Sprints', instructor: 'AJ&Smart', level: 'INTERMEDIATE', price: 199000, rating: 4.57, thumbnail: 'https://i.ytimg.com/vi/IFHfsRNTGCM/maxresdefault.jpg' },
  { title: 'CCNP ENCOR and BGP Labs', instructor: 'David Bombal', level: 'ADVANCED', price: 349000, rating: 4.29, thumbnail: 'https://i.ytimg.com/vi/Ypk77FytrWw/mqdefault.jpg' },
  { title: 'Python for Data Beginners', instructor: 'Alex The Analyst', level: 'BEGINNER', price: 0, rating: 4.2, thumbnail: 'https://i.ytimg.com/vi/WUeBzT43JyY/mqdefault.jpg' },
  { title: 'Introduction to Economics', instructor: 'Khan Academy', level: 'BEGINNER', price: 0, rating: 4.32, thumbnail: 'https://i.ytimg.com/vi/wCHm5SdNO5U/mqdefault.jpg' },
  { title: 'Prompt Engineering Course', instructor: 'Aleksandar Popovic', level: 'BEGINNER', price: 0, rating: 4.35, thumbnail: 'https://i.ytimg.com/vi/AgGu96_rnXo/mqdefault.jpg' },
  { title: 'Learn Vue 3: Step by Step', instructor: 'Laracasts', level: 'BEGINNER', price: 249000, rating: 4.31, thumbnail: 'https://i.ytimg.com/vi/BZwn47RPiAM/mqdefault.jpg' },
];

/** 5 bài đầu của khóa được chọn, đúng tên trên production; bài đang học là bài thứ 2. */
export const DEMO_LESSONS: ReadonlyArray<string> = [
  'How To Run Amazing Remote Design Sprints!',
  "Jason Fried's Remote Work Secrets (An Interview)",
  'Remote Design Sprints - Your Ultimate Guide! (In Miro)',
  'Remote Design Sprints - Everything You NEED To Know!',
  'The Essential Tool For Running Amazing Workshops! (2022)',
];
