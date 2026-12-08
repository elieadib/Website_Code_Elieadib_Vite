import React from "react";
import PeopleWorkspace from "@/components/faces/PeopleWorkspace";

export const metadata = {
  title: "People & Faces | Moments of Joy",
  description:
    "Identify family members and friends in your photos and automatically tag your library for instant search by name.",
};

export default function PeoplePage() {
  return <PeopleWorkspace />;
}
