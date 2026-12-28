import { RouterProvider, createBrowserHistory } from "@tanstack/react-router";
import type { RouterHistory } from "@tanstack/react-router";
import { ActionToastProvider } from "@martins-monorepo/ui-lib";
import { useState } from "react";

import { CourseCollectionsProvider, createCourseCollections } from "../entities/course/index.ts";
import { createCoursesApi } from "../shared/api/index.ts";
import { createAppRouter } from "./router.tsx";

export function App({ history }: { history?: RouterHistory }) {
  const [collections] = useState(() => createCourseCollections(createCoursesApi()));
  const [router] = useState(() => createAppRouter(history ?? createBrowserHistory()));
  return (
    <CourseCollectionsProvider value={collections}>
      <ActionToastProvider>
        <RouterProvider router={router} />
      </ActionToastProvider>
    </CourseCollectionsProvider>
  );
}
