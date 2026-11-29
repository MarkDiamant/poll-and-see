import type { Metadata } from "next";
import HomeClient from "./HomeClient";

const HOME_TITLE = "Poll & See | Create free polls and see what people think";

export const metadata: Metadata = {
  title: HOME_TITLE,
  alternates: { canonical: "https://www.pollandsee.com" },
  // openGraph replaces the layout's whole object, so the unchanged fields are repeated here.
  openGraph: {
    title: HOME_TITLE,
    description:
      "Create polls in seconds. Vote instantly. See what people really think.",
    url: "https://www.pollandsee.com",
    siteName: "Poll & See",
    type: "website",
    images: [
      {
        url: "https://www.pollandsee.com/og-homepage.jpg?v=1",
        width: 1200,
        height: 630,
        alt: "Poll & See",
      },
    ],
  },
};

export default function Page() {
  return <HomeClient />;
}
