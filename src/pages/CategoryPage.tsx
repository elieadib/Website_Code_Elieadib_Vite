"use client";

import React, { useState, useEffect, useMemo, useRef, Suspense } from "react";
import { Link, useParams, useNavigate } from "react-router";
import { EventFolder, MediaItem } from "@/lib/types";
import LightboxModal from "@/components/LightboxModal";
import MusicToggle from "@/components/MusicToggle";
import SystemControlsMenu from "@/components/SystemControlsMenu";
import MemorySpotlight from "@/components/MemorySpotlight";
import { useBackgroundMusic } from "@/components/BackgroundMusicProvider";
import PhotoAlbumGrid from "@/components/PhotoAlbumGrid";
import AlbumPhotosView from "@/components/AlbumPhotosView";
import VideoFolderGrid from "@/components/VideoFolderGrid";
import FolderVideosView from "@/components/FolderVideosView";
import LegacyEventCarousels from "@/components/LegacyEventCarousels";
import { withViewTransition } from "@/lib/view-transition";
import { usePortfolio } from "@/components/PortfolioProvider";
import {
  ArrowLeft,
  FolderOpen,
  Search,
  Users,
} from "lucide-react";

function CategoryPageContent() {
  const params = useParams();
  const navigate = useNavigate();
  const slug = params?.slug as string;

  const { data, loading, isRefreshing, refreshPortfolio, openSearch } = usePortfolio();
  const [searchQuery, setSearchQuery] = useState("");

  // 2-tier navigation state
  const [selectedFolderId, setSelectedFolderId] = useState<string | null>(null);
  const [layoutMode, setLayoutMode] = useState<"grid" | "carousels">("grid");

  // Lightbox modal state
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const [lightboxItems, setLightboxItems] = useState<MediaItem[]>([]);
  const [lightboxIndex, setLightboxIndex] = useState(0);
  const [lightboxSlideshow, setLightboxSlideshow] = useState(false);
  const [activeEvent, setActiveEvent] = useState<EventFolder | null>(null);

  const { pauseMusic, resumeMusic } = useBackgroundMusic();

  const activeCategory = data?.categories.find(
    (c) => c.slug === slug || c.id === slug
  );

  const isMixedCategory =
    activeCategory?.type === "mixed" || slug === "vacation-photos";

  const isPhotoCategory =
    (activeCategory?.type === "photo" || slug === "kids-photos") &&
    !isMixedCategory;

  const isVideoCategory =
    (activeCategory?.type === "video" ||
      slug === "kids-videos" ||
      slug === "vacation-videos") &&
    !isMixedCategory;

  const isSingleLevelVideoCategory =
    isVideoCategory &&
    (slug === "vacation-videos" || activeCategory?.singleLevel === true);

  const selectedEvent = useMemo(() => {
    if (!selectedFolderId || !activeCategory) return null;
    return activeCategory.events.find((e) => e.id === selectedFolderId) || null;
  }, [selectedFolderId, activeCategory]);

  const allCategoryVideosEvent = useMemo<EventFolder | null>(() => {
    if (!activeCategory || !isSingleLevelVideoCategory) return null;
    const allVideos = activeCategory.events.flatMap((e) =>
      e.items.filter((i) => i.type === "video")
    );
    return {
      id: "all-videos",
      folderName: activeCategory.folderName,
      title: activeCategory.name,
      rawDate: "",
      formattedDate: "",
      categorySlug: activeCategory.slug,
      categoryName: activeCategory.name,
      coverMedia: allVideos[0] || activeCategory.events[0]?.coverMedia,
      items: allVideos,
      photoCount: 0,
      videoCount: allVideos.length,
    };
  }, [activeCategory, isSingleLevelVideoCategory]);

  // Restore album and media from URL on mount or when switching categories
  const hasRestoredUrlRef = useRef(false);
  useEffect(() => {
    hasRestoredUrlRef.current = false;
    setSelectedFolderId(null);
    setLightboxOpen(false);
  }, [slug]);

  useEffect(() => {
    if (!activeCategory || hasRestoredUrlRef.current) return;
    if (typeof window === "undefined") return;

    const search = new URLSearchParams(window.location.search);
    const albumParam = search.get("album");
    const mediaParam = search.get("media");

    if (isSingleLevelVideoCategory && allCategoryVideosEvent) {
      hasRestoredUrlRef.current = true;
      if (mediaParam) {
        const itemsToView = allCategoryVideosEvent.items.filter((i) => i.type === "video");
        const itemIdx = itemsToView.findIndex((i) => i.id === mediaParam);
        if (itemIdx >= 0) {
          const it = itemsToView[itemIdx];
          if (it.type === "video") pauseMusic();
          setActiveEvent(allCategoryVideosEvent);
          setLightboxItems(itemsToView);
          setLightboxIndex(itemIdx);
          setLightboxSlideshow(false);
          setLightboxOpen(true);
        }
      }
      return;
    }

    if (albumParam) {
      const foundEvent = activeCategory.events.find((e) => e.id === albumParam);
      if (foundEvent) {
        setSelectedFolderId(foundEvent.id);
        hasRestoredUrlRef.current = true;
        if (mediaParam) {
          const itemsToView = isMixedCategory
            ? foundEvent.items
            : isPhotoCategory
            ? foundEvent.items.filter((i) => i.type === "photo")
            : foundEvent.items.filter((i) => i.type === "video");
          const itemIdx = itemsToView.findIndex((i) => i.id === mediaParam);
          if (itemIdx >= 0) {
            const it = itemsToView[itemIdx];
            if (it.type === "video") pauseMusic();
            setActiveEvent(foundEvent);
            setLightboxItems(itemsToView);
            setLightboxIndex(itemIdx);
            setLightboxSlideshow(false);
            setLightboxOpen(true);
          }
        }
      }
    }
  }, [activeCategory, isMixedCategory, isPhotoCategory, isSingleLevelVideoCategory, allCategoryVideosEvent, pauseMusic]);

  // Handle browser Back / Forward buttons (popstate)
  const lightboxPushedHistoryRef = useRef(false);
  useEffect(() => {
    const handlePopState = () => {
      if (typeof window === "undefined") return;
      lightboxPushedHistoryRef.current = false;
      const search = new URLSearchParams(window.location.search);
      const albumParam = search.get("album");
      const mediaParam = search.get("media");

      if (!mediaParam) {
        setLightboxOpen(false);
        resumeMusic();
      }
      if (albumParam) {
        setSelectedFolderId(albumParam);
      } else {
        setSelectedFolderId(null);
      }
    };

    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, [resumeMusic]);

  const handleSelectFolder = (event: EventFolder) => {
    withViewTransition(() => {
      setSelectedFolderId(event.id);
    });
    if (typeof window !== "undefined") {
      const url = new URL(window.location.href);
      url.searchParams.set("album", event.id);
      url.searchParams.delete("media");
      window.history.pushState({ folderId: event.id }, "", url.toString());
      window.scrollTo({ top: 280, behavior: "smooth" });
    }
  };

  const handleBackToFolders = () => {
    withViewTransition(() => {
      setSelectedFolderId(null);
    });
    if (typeof window !== "undefined") {
      const url = new URL(window.location.href);
      url.searchParams.delete("album");
      url.searchParams.delete("media");
      window.history.pushState({}, "", url.toString());
    }
  };

  const handleCloseLightbox = () => {
    withViewTransition(() => {
      setLightboxOpen(false);
    });
    resumeMusic();
    if (typeof window !== "undefined") {
      if (lightboxPushedHistoryRef.current) {
        lightboxPushedHistoryRef.current = false;
        window.history.back();
        return;
      }
      const url = new URL(window.location.href);
      url.searchParams.delete("media");
      if (selectedFolderId && !isSingleLevelVideoCategory) {
        url.searchParams.set("album", selectedFolderId);
      } else {
        url.searchParams.delete("album");
      }
      window.history.replaceState({ folderId: selectedFolderId }, "", url.toString());
    }
  };

  const handleLightboxItemChange = (item: MediaItem) => {
    if (typeof window !== "undefined") {
      const url = new URL(window.location.href);
      if (selectedFolderId && !isSingleLevelVideoCategory) {
        url.searchParams.set("album", selectedFolderId);
      } else {
        url.searchParams.delete("album");
      }
      url.searchParams.set("media", item.id);
      window.history.replaceState({ folderId: selectedFolderId, mediaId: item.id }, "", url.toString());
    }
  };

  const handleOpenAlbumPhoto = (item: MediaItem, index: number, customItems?: MediaItem[]) => {
    if (!selectedEvent) return;
    if (item.type === "video") {
      pauseMusic();
    }
    const itemsToView =
      customItems && customItems.length > 0
        ? customItems
        : isMixedCategory
        ? selectedEvent.items
        : selectedEvent.items.filter((i) => i.type === "photo");
    const itemIdx = itemsToView.findIndex((i) => i.id === item.id);
    const resolvedIdx = itemIdx >= 0 ? itemIdx : index >= 0 && index < itemsToView.length ? index : 0;

    withViewTransition(() => {
      setActiveEvent(selectedEvent);
      setLightboxItems(itemsToView);
      setLightboxIndex(resolvedIdx);
      setLightboxSlideshow(false);
      setLightboxOpen(true);
    });

    if (typeof window !== "undefined") {
      const url = new URL(window.location.href);
      url.searchParams.set("album", selectedEvent.id);
      url.searchParams.set("media", item.id);
      lightboxPushedHistoryRef.current = true;
      window.history.pushState({ folderId: selectedEvent.id, mediaId: item.id }, "", url.toString());
    }
  };

  const handleStartAlbumSlideshow = (customItems?: MediaItem[] | unknown) => {
    if (!selectedEvent) return;
    const itemsToView =
      Array.isArray(customItems) && customItems.length > 0
        ? customItems
        : isMixedCategory
        ? selectedEvent.items
        : selectedEvent.items.filter((i) => i.type === "photo");
    if (itemsToView.length === 0) return;
    if (itemsToView[0].type === "video") {
      pauseMusic();
    }
    withViewTransition(() => {
      setActiveEvent(selectedEvent);
      setLightboxItems(itemsToView);
      setLightboxIndex(0);
      setLightboxSlideshow(true);
      setLightboxOpen(true);
    });
    if (typeof window !== "undefined" && itemsToView[0]) {
      const url = new URL(window.location.href);
      url.searchParams.set("album", selectedEvent.id);
      url.searchParams.set("media", itemsToView[0].id);
      lightboxPushedHistoryRef.current = true;
      window.history.pushState(
        { folderId: selectedEvent.id, mediaId: itemsToView[0].id },
        "",
        url.toString()
      );
    }
  };

  const handleOpenFolderVideo = (item: MediaItem, index: number, customItems?: MediaItem[]) => {
    const eventToUse = isSingleLevelVideoCategory ? allCategoryVideosEvent : selectedEvent;
    if (!eventToUse) return;
    pauseMusic();
    const videoItems =
      Array.isArray(customItems) && customItems.length > 0
        ? customItems
        : eventToUse.items.filter((i) => i.type === "video");
    const itemIdx = videoItems.findIndex((i) => i.id === item.id);

    withViewTransition(() => {
      setActiveEvent(eventToUse);
      setLightboxItems(videoItems);
      setLightboxIndex(itemIdx >= 0 ? itemIdx : index);
      setLightboxSlideshow(false);
      setLightboxOpen(true);
    });

    if (typeof window !== "undefined") {
      const url = new URL(window.location.href);
      if (!isSingleLevelVideoCategory) {
        url.searchParams.set("album", eventToUse.id);
      } else {
        url.searchParams.delete("album");
      }
      url.searchParams.set("media", item.id);
      lightboxPushedHistoryRef.current = true;
      window.history.pushState({ folderId: eventToUse.id, mediaId: item.id }, "", url.toString());
    }
  };

  const handleOpenMedia = (item: MediaItem, event: EventFolder) => {
    if (item.type === "video") {
      pauseMusic();
    }
    const index = event.items.findIndex((i) => i.id === item.id);
    withViewTransition(() => {
      setActiveEvent(event);
      setLightboxItems(event.items);
      setLightboxIndex(index >= 0 ? index : 0);
      setLightboxSlideshow(false);
      setLightboxOpen(true);
    });

    if (typeof window !== "undefined") {
      const url = new URL(window.location.href);
      url.searchParams.set("album", event.id);
      url.searchParams.set("media", item.id);
      lightboxPushedHistoryRef.current = true;
      window.history.pushState({ folderId: event.id, mediaId: item.id }, "", url.toString());
    }
  };

  const handleOpenFullEvent = (event: EventFolder) => {
    if (event.coverMedia?.type === "video") {
      pauseMusic();
    }
    withViewTransition(() => {
      setActiveEvent(event);
      setLightboxItems(event.items);
      setLightboxIndex(0);
      setLightboxSlideshow(false);
      setLightboxOpen(true);
    });
  };

  if (loading || !data) {
    return (
      <div className="min-h-dvh flex flex-col items-center justify-center bg-[#f6f7f8] dark:bg-[#09090b] text-[#111317] dark:text-[#fafaf9] px-6 text-center">
        <div className="w-10 h-10 border-2 border-amber-500 border-t-transparent rounded-full animate-spin mb-5" />
        <h3 className="font-display font-semibold text-[22px] tracking-[-0.02em]">
          Loading collection...
        </h3>
      </div>
    );
  }

  if (!activeCategory) {
    return (
      <div className="min-h-dvh flex flex-col items-center justify-center bg-[#f6f7f8] dark:bg-[#09090b] text-[#111317] dark:text-[#fafaf9] p-6 text-center">
        <FolderOpen className="w-12 h-12 text-zinc-400 dark:text-zinc-600 mb-4" />
        <h2 className="font-display text-[28px] font-semibold tracking-[-0.02em]">
          Collection not found
        </h2>
        <p className="text-[15px] text-[#525866] dark:text-[#a8a29e] mt-2 mb-6">
          The collection &quot;{slug}&quot; could not be found.
        </p>
        <Link
          to="/"
          className="px-5 py-2.5 rounded-full bg-amber-500 hover:bg-amber-400 text-zinc-950 text-[13px] font-semibold transition-colors duration-150 inline-flex items-center gap-2"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Return to home</span>
        </Link>
      </div>
    );
  }

  const categories = data.categories || [];

  const filteredEvents = activeCategory.events.filter((e) => {
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase();
    return (
      e.title.toLowerCase().includes(q) ||
      e.formattedDate.toLowerCase().includes(q) ||
      e.items.some((i) => i.title.toLowerCase().includes(q) || i.filename.toLowerCase().includes(q))
    );
  });

  const showSpotlight =
    layoutMode === "grid" &&
    !selectedEvent &&
    !isSingleLevelVideoCategory &&
    !searchQuery.trim() &&
    filteredEvents.length >= 3;

  return (
    <div className="min-h-dvh bg-[#f6f7f8] dark:bg-[#09090b] text-[#111317] dark:text-[#fafaf9] flex flex-col justify-between transition-[background-color,color] duration-200">
      {/* Editorial Single-Line Sticky Header */}
      <header className="sticky top-0 z-40 bg-[#f6f7f8]/92 dark:bg-[#09090b]/92 backdrop-blur-xl border-b border-zinc-900/10 dark:border-white/10 px-5 sm:px-10 py-3">
        <div className="max-w-7xl mx-auto flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <Link
              to="/"
              className="inline-flex items-center gap-2 text-[13px] font-medium text-[#525866] dark:text-[#a8a29e] hover:text-[#111317] dark:hover:text-[#fafaf9] transition-colors duration-150 shrink-0"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Home</span>
            </Link>

            <span className="h-4 w-px bg-zinc-900/15 dark:bg-white/15 shrink-0" aria-hidden="true" />

            <Link
              to="/"
              className="font-display font-semibold text-[19px] sm:text-[21px] tracking-[-0.025em] text-[#111317] dark:text-[#fafaf9] hover:text-amber-600 dark:hover:text-amber-400 transition-colors duration-150 truncate"
            >
              Moments of Joy
            </Link>

            {/* Desktop Connected Segmented Category Switcher */}
            {categories.length > 1 && (
              <div
                role="tablist"
                aria-label="Select collection"
                className="hidden xl:inline-flex items-center p-1 rounded-full bg-zinc-900/[0.06] dark:bg-white/[0.07] border border-zinc-900/10 dark:border-white/10 ml-2"
              >
                {categories.map((c) => {
                  const isCurrent = c.slug === activeCategory.slug;
                  return (
                    <button
                      key={c.id}
                      type="button"
                      role="tab"
                      aria-selected={isCurrent}
                      onClick={() => {
                        setSelectedFolderId(null);
                        navigate(`/category/${c.slug}`);
                      }}
                      className={`px-3.5 py-1.5 rounded-full text-[13px] font-medium transition-[background-color,color] duration-150 cursor-pointer whitespace-nowrap ${
                        isCurrent
                          ? "bg-white dark:bg-[#fafaf9] text-[#111317] shadow-sm font-semibold"
                          : "text-[#525866] dark:text-[#a8a29e] hover:text-[#111317] dark:hover:text-white"
                      }`}
                    >
                      {c.name}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <Link
              to="/people"
              className="hidden sm:inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[38px] rounded-full bg-white/90 hover:bg-white dark:bg-white/10 dark:hover:bg-white/15 text-[#111317] dark:text-[#fafaf9] text-[13px] font-medium border border-zinc-900/12 dark:border-white/15 transition-[background-color,border-color] duration-150 whitespace-nowrap"
              title="Identify people and auto-tag photos for name search"
            >
              <Users className="w-4 h-4 text-amber-500 dark:text-amber-400 shrink-0" />
              <span className="hidden md:inline">People</span>
            </Link>

            <button
              type="button"
              onClick={() => openSearch(searchQuery)}
              className="inline-flex items-center gap-2 px-3.5 py-2 min-h-[38px] rounded-full bg-white/90 hover:bg-white dark:bg-white/10 dark:hover:bg-white/15 text-[#111317] dark:text-[#fafaf9] text-[13px] font-medium border border-zinc-900/12 dark:border-white/15 transition-[background-color,border-color] duration-150 cursor-pointer"
              title="Search naturally by description, AI tags, people, or categories (Cmd+K)"
            >
              <Search className="w-4 h-4 text-amber-500 dark:text-amber-400 shrink-0" />
              <span className="hidden md:inline">Search</span>
              <kbd className="hidden lg:inline text-[13px] text-[#525866] dark:text-[#a8a29e] tabular-nums">
                ⌘K
              </kbd>
            </button>

            <MusicToggle variant="adaptive" />

            <SystemControlsMenu
              variant="adaptive"
              isRefreshing={isRefreshing}
              onSync={() => refreshPortfolio(true)}
              layoutMode={layoutMode}
              onToggleLayoutMode={() => setLayoutMode(layoutMode === "grid" ? "carousels" : "grid")}
            />
          </div>
        </div>
      </header>

      {/* Main Content Area */}
      <main className="flex-1 max-w-7xl mx-auto px-5 sm:px-10 py-8 sm:py-12 w-full">
        {/* Editorial Collection Masthead (shown when viewing album grid or single-level videos) */}
        {!selectedEvent && !isSingleLevelVideoCategory && (
          <div className="pb-8 mb-8 border-b border-zinc-900/10 dark:border-white/10">
            <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
              <div>
                <h1 className="font-display text-[32px] sm:text-[46px] font-semibold text-[#111317] dark:text-[#fafaf9] tracking-[-0.03em] leading-[1.05]">
                  {activeCategory.name}
                </h1>
                <p className="mt-2.5 text-[15px] text-[#525866] dark:text-[#a8a29e] max-w-[56ch]">
                  {activeCategory.description}
                </p>
              </div>

              <div className="text-[13px] text-[#525866] dark:text-[#a8a29e] tabular-nums md:text-right shrink-0">
                <span className="font-medium text-[#111317] dark:text-[#fafaf9]">
                  {activeCategory.events.length.toLocaleString()}{" "}
                  {activeCategory.events.length === 1 ? "album" : "albums"}
                </span>
                {" · "}
                <span>
                  {activeCategory.totalItems.toLocaleString()}{" "}
                  {activeCategory.totalItems === 1 ? "memory" : "memories"}
                </span>
              </div>
            </div>

            {/* Mobile / Tablet Connected Segmented Category Switcher */}
            {categories.length > 1 && (
              <div
                role="tablist"
                aria-label="Select collection"
                className="inline-flex xl:hidden items-center p-1 rounded-full bg-zinc-900/[0.06] dark:bg-white/[0.07] border border-zinc-900/10 dark:border-white/10 mt-6 overflow-x-auto max-w-full no-scrollbar"
              >
                {categories.map((c) => {
                  const isCurrent = c.slug === activeCategory.slug;
                  return (
                    <button
                      key={c.id}
                      type="button"
                      role="tab"
                      aria-selected={isCurrent}
                      onClick={() => {
                        setSelectedFolderId(null);
                        navigate(`/category/${c.slug}`);
                      }}
                      className={`px-3.5 py-1.5 rounded-full text-[13px] font-medium transition-[background-color,color] duration-150 cursor-pointer whitespace-nowrap ${
                        isCurrent
                          ? "bg-white dark:bg-[#fafaf9] text-[#111317] shadow-sm font-semibold"
                          : "text-[#525866] dark:text-[#a8a29e]"
                      }`}
                    >
                      {c.name}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {showSpotlight && (
          <MemorySpotlight
            events={filteredEvents}
            onSelectEvent={handleSelectFolder}
          />
        )}

        {layoutMode === "grid" ? (
          isPhotoCategory || isMixedCategory ? (
            selectedEvent ? (
              <AlbumPhotosView
                event={selectedEvent}
                categoryName={activeCategory.name}
                onBack={handleBackToFolders}
                onOpenPhoto={handleOpenAlbumPhoto}
                onStartSlideshow={handleStartAlbumSlideshow}
                accentColor={activeCategory.accentColor}
              />
            ) : (
              <PhotoAlbumGrid
                events={filteredEvents}
                onSelectAlbum={handleSelectFolder}
                accentColor={activeCategory.accentColor}
                title={isMixedCategory ? `${activeCategory.name} Albums` : "Photo Albums"}
                subtitle={
                  isMixedCategory
                    ? "Click any album to explore all photos and videos"
                    : "Click any album to explore its complete photo collection"
                }
              />
            )
          ) : isVideoCategory ? (
            isSingleLevelVideoCategory && allCategoryVideosEvent ? (
              <FolderVideosView
                event={allCategoryVideosEvent}
                categoryName={activeCategory.name}
                onBack={() => navigate("/")}
                onOpenVideo={handleOpenFolderVideo}
                accentColor={activeCategory.accentColor}
                backButtonLabel="Back to All Collections"
                hideFolderSubtitle={true}
              />
            ) : selectedEvent ? (
              <FolderVideosView
                event={selectedEvent}
                categoryName={activeCategory.name}
                onBack={handleBackToFolders}
                onOpenVideo={handleOpenFolderVideo}
                accentColor={activeCategory.accentColor}
              />
            ) : (
              <VideoFolderGrid
                events={filteredEvents}
                onSelectFolder={handleSelectFolder}
                accentColor={activeCategory.accentColor}
              />
            )
          ) : (
            <LegacyEventCarousels
              events={filteredEvents}
              searchQuery={searchQuery}
              onClearSearch={() => setSearchQuery("")}
              onOpenMedia={handleOpenMedia}
              onOpenFullEvent={handleOpenFullEvent}
            />
          )
        ) : (
          <LegacyEventCarousels
            events={filteredEvents}
            searchQuery={searchQuery}
            onClearSearch={() => setSearchQuery("")}
            onOpenMedia={handleOpenMedia}
            onOpenFullEvent={handleOpenFullEvent}
          />
        )}
      </main>

      {/* Editorial Footer */}
      <footer className="border-t border-zinc-900/10 dark:border-white/10 bg-[#f6f7f8] dark:bg-[#09090b] py-6 px-5 sm:px-10 text-[13px] text-[#525866] dark:text-[#a8a29e]">
        <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-4">
          <Link
            to="/"
            className="inline-flex items-center gap-2 font-medium text-[#111317] dark:text-[#fafaf9] hover:text-amber-600 dark:hover:text-amber-400 transition-colors duration-150"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back to all collections</span>
          </Link>
          <div className="tabular-nums">
            Viewing{" "}
            <strong className="font-semibold text-[#111317] dark:text-[#fafaf9]">
              {activeCategory.name}
            </strong>
            {" · "}
            {isSingleLevelVideoCategory
              ? `${activeCategory.totalVideos.toLocaleString()} videos`
              : `${activeCategory.events.length.toLocaleString()} albums`}
          </div>
        </div>
      </footer>

      <LightboxModal
        items={lightboxItems}
        initialIndex={lightboxIndex}
        event={activeEvent}
        isOpen={lightboxOpen}
        onClose={handleCloseLightbox}
        onItemChange={handleLightboxItemChange}
        initialSlideshow={lightboxSlideshow}
      />
    </div>
  );
}

export default function CategoryPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-dvh flex flex-col items-center justify-center bg-[#f6f7f8] dark:bg-[#09090b] text-[#111317] dark:text-[#fafaf9] px-6 text-center">
          <div className="w-10 h-10 border-2 border-amber-500 border-t-transparent rounded-full animate-spin mb-5" />
          <h3 className="font-display font-semibold text-[22px] tracking-[-0.02em]">
            Loading collection...
          </h3>
        </div>
      }
    >
      <CategoryPageContent />
    </Suspense>
  );
}
