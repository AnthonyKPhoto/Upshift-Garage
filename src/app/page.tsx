"use client";

import { useEffect, useMemo, useState } from "react";
import {
  DndContext, closestCenter, KeyboardSensor, PointerSensor, useSensor, useSensors, type DragEndEvent,
} from "@dnd-kit/core";
import {
  SortableContext, arrayMove, rectSortingStrategy, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { usePrefs } from "@/hooks/use-prefs";
import { CAR_PHOTO_CLASS } from "@/lib/car-photo-size";
import { setPrefs, DASHBOARD_SECTIONS, type DashboardSection } from "@/lib/prefs";
import Link from "next/link";
import Image from "next/image";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import {
  Car, DollarSign, Wrench, FolderOpen, Bell,
  Plus, ArrowRight, ShoppingCart, Package, BarChart3, TrendingUp,
  Zap, Activity, ClipboardList, GripVertical, LayoutGrid, Check, RotateCcw,
} from "lucide-react";
import { formatCurrency, calcBuildCompletion } from "@/lib/utils";

type ActivityType = "mod" | "service" | "file" | "alert";
interface ActivityItem {
  type: ActivityType; id: string; text: string; sub: string;
  vehicleId: string | null; createdAt: string;
}
interface Vehicle {
  id: string; name?: string; year: number; make: string; model: string;
  trim?: string; photoUrl?: string;
  modifications: { id: string; status: string; price?: number | null }[];
  _count: { modifications: number; maintenanceLogs: number };
}

const QUICK_LINKS = [
  { href: "/budget",   icon: BarChart3,    label: "Budget",          desc: "Track spending by category" },
  { href: "/products", icon: ShoppingCart, label: "Product Tracker", desc: "Watch prices on parts" },
  { href: "/vendors",  icon: Package,      label: "Vendors",         desc: "Your trusted suppliers" },
  { href: "/garage",   icon: Car,          label: "Garage",          desc: "All vehicles & builds" },
];

const ACTIVITY_ICONS: Record<ActivityType, React.ComponentType<{ className?: string }>> = {
  mod: Wrench, service: ClipboardList, file: FolderOpen, alert: Bell,
};
const ACTIVITY_DOT: Record<ActivityType, string> = {
  mod: "bg-theme", service: "bg-blue-500", file: "bg-purple-500", alert: "bg-green-500",
};
const ACTIVITY_ICON_COLOR: Record<ActivityType, string> = {
  mod: "text-theme", service: "text-blue-400", file: "text-purple-400", alert: "text-green-400",
};

function timeGreeting() {
  const h = new Date().getHours();
  if (h < 12) return "Good morning";
  if (h < 17) return "Good afternoon";
  return "Good evening";
}

// ── Page ───────────────────────────────────────────────────────────────────────

const SECTION_LABELS: Record<DashboardSection, string> = {
  stats: "Totals", garage: "My Garage", activity: "Recent Activity", quick: "Quick Access",
};

export default function DashboardPage() {
  const prefs = usePrefs();
  const [editing, setEditing] = useState(false);
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }), // a tap/click isn't a drag
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [activity, setActivity] = useState<ActivityItem[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const fetchAll = () =>
      Promise.all([
        fetch("/api/vehicles").then(r => r.json()),
        fetch("/api/activity").then(r => r.json()).catch(() => []),
      ]).then(([v, a]) => {
        setVehicles(Array.isArray(v) ? v : []);
        setActivity(Array.isArray(a) ? a : []);
        setLoading(false);
      }).catch(() => setLoading(false));

    fetchAll();
    const onFocus = () => fetchAll();
    window.addEventListener("focus", onFocus);
    const interval = setInterval(fetchAll, 30_000);
    return () => { window.removeEventListener("focus", onFocus); clearInterval(interval); };
  }, []);

  const totalMods      = vehicles.reduce((s, v) => s + v._count.modifications, 0);
  const totalInstalled = vehicles.reduce((s, v) => s + v.modifications.filter(m => m.status === "INSTALLED").length, 0);
  const totalInvested  = vehicles.reduce(
    (s, v) => s + v.modifications.filter(m => m.status === "INSTALLED").reduce((ms, m) => ms + (m.price ?? 0), 0), 0
  );

  // The user's saved order first, then anything new in its default position.
  const orderedVehicles = useMemo(() => {
    const rank = new Map(prefs.vehicleOrder.map((id, i) => [id, i]));
    return [...vehicles].sort((a, b) => (rank.get(a.id) ?? 1e6 + vehicles.indexOf(a)) - (rank.get(b.id) ?? 1e6 + vehicles.indexOf(b)));
  }, [vehicles, prefs.vehicleOrder]);
  const sections = prefs.dashboardOrder;

  const onSectionDrag = ({ active, over }: DragEndEvent) => {
    if (!over || active.id === over.id) return;
    const from = sections.indexOf(active.id as DashboardSection), to = sections.indexOf(over.id as DashboardSection);
    if (from >= 0 && to >= 0) setPrefs({ dashboardOrder: arrayMove(sections, from, to) });
  };
  const onVehicleDrag = ({ active, over }: DragEndEvent) => {
    if (!over || active.id === over.id) return;
    const ids = orderedVehicles.map((v) => v.id);
    const from = ids.indexOf(String(active.id)), to = ids.indexOf(String(over.id));
    if (from >= 0 && to >= 0) setPrefs({ vehicleOrder: arrayMove(ids, from, to) });
  };
  const resetLayout = () => setPrefs({ dashboardOrder: DASHBOARD_SECTIONS, vehicleOrder: [] });

  const today = new Date().toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" });

  if (loading) return (
    <div className="flex items-center justify-center h-64">
      <div className="flex items-center gap-3 text-muted-foreground text-sm">
        <div className="w-4 h-4 border-2 border-theme border-t-transparent rounded-full animate-spin" />
        Loading…
      </div>
    </div>
  );

  return (
    <div className="animate-fade-in space-y-8">
      {/* ── Header ───────────────────────────────────────────────────────────── */}
      <div className="-mx-3 -mt-4 md:-mx-6 md:-mt-8 px-3 md:px-6 pt-6 md:pt-8 pb-6 relative overflow-hidden border-b border-border/60">
        <div className="absolute inset-0 bg-gradient-to-br from-background via-background to-theme/5 pointer-events-none" />
        <div className="absolute top-0 right-0 w-96 h-48 bg-theme/6 rounded-full blur-3xl -translate-y-12 translate-x-12 pointer-events-none" />

        <div className="relative">
          <div className="flex items-start justify-between gap-3 flex-wrap">
            <div>
              <p className="text-xs font-medium text-muted-foreground/50 tracking-widest uppercase mb-1">{today}</p>
              <h1 className="text-3xl font-bold tracking-tight">{timeGreeting()}</h1>
              {vehicles.length > 0 && (
                <p className="text-sm text-muted-foreground mt-1">
                  {vehicles.length} build{vehicles.length !== 1 ? "s" : ""} · {totalMods} mod{totalMods !== 1 ? "s" : ""} tracked
                </p>
              )}
            </div>
            <div className="flex items-center gap-2">
              {vehicles.length > 0 && (
                <Button size="sm" variant={editing ? "default" : "outline"} onClick={() => setEditing((e) => !e)}
                  className={editing ? "gap-2 bg-theme hover:brightness-90" : "gap-2"} aria-pressed={editing}>
                  {editing ? <><Check className="w-4 h-4" /> Done</> : <><LayoutGrid className="w-4 h-4" /> Customize</>}
                </Button>
              )}
              <Link href="/garage">
                <Button size="sm" className="gap-2 bg-theme hover:brightness-90">
                  <Plus className="w-4 h-4" /> Add Vehicle
                </Button>
              </Link>
            </div>
          </div>
        </div>
      </div>

      {editing && (
        <div className="flex flex-wrap items-center gap-3 rounded-xl border border-dashed border-theme/40 bg-theme/5 px-4 py-3 text-sm">
          <GripVertical className="w-4 h-4 text-theme" />
          <span className="flex-1 min-w-[200px]">Drag sections by their handle, and drag cars to reorder them. Saved to your account as you go.</span>
          <Button size="sm" variant="ghost" className="gap-1.5" onClick={resetLayout}><RotateCcw className="w-3.5 h-3.5" /> Reset layout</Button>
        </div>
      )}

      {/* ── Empty state ───────────────────────────────────────────────────────── */}
      {vehicles.length === 0 && (
        <div className="flex flex-col items-center justify-center py-24 text-center">
          <div className="w-20 h-20 rounded-2xl bg-theme/10 ring-1 ring-theme/20 flex items-center justify-center mb-5">
            <Zap className="w-10 h-10 text-theme" />
          </div>
          <h2 className="text-xl font-bold mb-2">Your garage is empty</h2>
          <p className="text-sm text-muted-foreground max-w-sm mb-6">
            Add your first vehicle to start tracking mods, maintenance, and build progress.
          </p>
          <Link href="/garage">
            <Button className="bg-theme hover:brightness-90 gap-2">
              <Plus className="w-4 h-4" /> Add First Vehicle
            </Button>
          </Link>
        </div>
      )}

      {vehicles.length > 0 && (() => {
        const render = (id: DashboardSection) => {
          switch (id) {
            case "stats": return <StatsStrip vehicles={vehicles.length} mods={totalMods} installed={totalInstalled} invested={totalInvested} />;
            case "garage": return (
              <GarageGrid vehicles={orderedVehicles} editing={editing} sensors={sensors} onDragEnd={onVehicleDrag} />
            );
            case "activity": return <ActivityTimeline items={activity} />;
            case "quick": return <QuickLinks />;
          }
        };

        if (editing) {
          return (
            <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onSectionDrag}>
              <SortableContext items={sections} strategy={verticalListSortingStrategy}>
                <div className="space-y-6">
                  {sections.map((id) => <SortableSection key={id} id={id}>{render(id)}</SortableSection>)}
                </div>
              </SortableContext>
            </DndContext>
          );
        }

        // Normal view: Recent Activity and Quick Access sit side by side when they're next to each other.
        const blocks: React.ReactNode[] = [];
        for (let i = 0; i < sections.length; i++) {
          const a = sections[i], b = sections[i + 1];
          const pair = (a === "activity" && b === "quick") || (a === "quick" && b === "activity");
          if (pair) {
            blocks.push(
              <div key={a + b} className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                {[a, b].map((id) => <div key={id} className={id === "activity" ? "lg:col-span-2" : ""}>{render(id)}</div>)}
              </div>
            );
            i++;
          } else {
            blocks.push(<div key={a}>{render(a)}</div>);
          }
        }
        return <>{blocks}</>;
      })()}
    </div>
  );
}

// ── Sortable wrappers ──────────────────────────────────────────────────────────

function SortableSection({ id, children }: { id: DashboardSection; children: React.ReactNode }) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id });
  return (
    <div ref={setNodeRef} style={{ transform: CSS.Transform.toString(transform), transition }}
      className={`relative rounded-2xl border-2 border-dashed p-3 transition-colors ${isDragging ? "z-10 border-theme bg-theme/5 shadow-2xl" : "border-border/70"}`}>
      <button ref={setActivatorNodeRef} {...attributes} {...listeners}
        className="mb-3 flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-xs font-semibold uppercase tracking-widest text-muted-foreground hover:text-foreground hover:bg-secondary cursor-grab active:cursor-grabbing touch-none"
        aria-label={`Move ${SECTION_LABELS[id]}`}>
        <GripVertical className="w-4 h-4" /> {SECTION_LABELS[id]}
      </button>
      {children}
    </div>
  );
}

function SortableVehicle({ vehicle }: { vehicle: Vehicle }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: vehicle.id });
  return (
    <div ref={setNodeRef} style={{ transform: CSS.Transform.toString(transform), transition }} {...attributes} {...listeners}
      className={`relative cursor-grab active:cursor-grabbing touch-none ${isDragging ? "z-10 opacity-90" : ""}`}
      aria-label={`Move ${vehicle.name || `${vehicle.year} ${vehicle.make} ${vehicle.model}`}`}>
      <div className="absolute top-3 left-3 z-10 flex items-center gap-1 rounded-full bg-black/55 px-2 py-1 text-[11px] font-semibold text-white backdrop-blur-sm">
        <GripVertical className="w-3.5 h-3.5" /> Drag
      </div>
      <div className={`rounded-2xl ${isDragging ? "ring-2 ring-theme shadow-2xl" : "ring-1 ring-dashed ring-border"}`}>
        <VehicleCard vehicle={vehicle} editing />
      </div>
    </div>
  );
}

// ── Sections ───────────────────────────────────────────────────────────────────

function StatsStrip({ vehicles, mods, installed, invested }: { vehicles: number; mods: number; installed: number; invested: number }) {
  return (
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
      {[
        { label: "Vehicles",   value: vehicles.toString(),      icon: Car,        color: "text-theme",    bg: "bg-theme/10",     stripe: "bg-theme/80" },
        { label: "Total Mods", value: mods.toString(),          icon: Wrench,     color: "text-blue-400", bg: "bg-blue-500/10",  stripe: "bg-blue-400/70" },
        { label: "Installed",  value: installed.toString(),     icon: TrendingUp, color: "text-green-400",bg: "bg-green-500/10", stripe: "bg-green-400/80" },
        { label: "Invested",   value: formatCurrency(invested), icon: DollarSign, color: "text-amber-400",bg: "bg-amber-500/10", stripe: "bg-amber-400/70" },
      ].map(({ label, value, icon: Icon, color, bg, stripe }) => (
        <div key={label} className="relative flex items-center gap-3 bg-card border border-border/60 rounded-xl px-4 py-3.5 overflow-hidden hover:-translate-y-px hover:shadow-lg hover:shadow-black/25 transition-all duration-200">
          <div className={`absolute left-0 top-0 bottom-0 w-[3px] ${stripe}`} />
          <div className={`w-9 h-9 rounded-xl flex items-center justify-center flex-shrink-0 ${bg}`}>
            <Icon className={`w-4 h-4 ${color}`} />
          </div>
          <div>
            <p className="text-[10px] font-bold text-muted-foreground/60 uppercase tracking-widest">{label}</p>
            <p className="text-xl font-bold leading-tight tabular-nums mt-0.5">{value}</p>
          </div>
        </div>
      ))}
    </div>
  );
}

function GarageGrid({ vehicles, editing, sensors, onDragEnd }: {
  vehicles: Vehicle[]; editing: boolean; sensors: ReturnType<typeof useSensors>; onDragEnd: (e: DragEndEvent) => void;
}) {
  return (
    <div>
      <div className="flex items-center justify-between mb-4">
        <div className="flex items-center gap-2.5">
          <div className="w-[3px] h-3.5 rounded-full bg-theme/50" />
          <h2 className="text-xs font-bold text-foreground/60 uppercase tracking-widest">My Garage</h2>
          <span className="text-xs font-semibold text-muted-foreground bg-secondary px-2 py-0.5 rounded-full">
            {vehicles.length}
          </span>
        </div>
        {!editing && (
          <Link href="/garage">
            <Button variant="ghost" size="sm" className="gap-1 text-xs text-muted-foreground h-7 px-2">
              Manage <ArrowRight className="w-3 h-3" />
            </Button>
          </Link>
        )}
      </div>
      {editing ? (
        <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
          <SortableContext items={vehicles.map((v) => v.id)} strategy={rectSortingStrategy}>
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
              {vehicles.map((v) => <SortableVehicle key={v.id} vehicle={v} />)}
            </div>
          </SortableContext>
        </DndContext>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
          {vehicles.map((v) => <VehicleCard key={v.id} vehicle={v} />)}
        </div>
      )}
    </div>
  );
}

// ── Vehicle card (used for every vehicle, uniform treatment) ───────────────────

function VehicleCard({ vehicle, editing = false }: { vehicle: Vehicle; editing?: boolean }) {
  const [imgErr, setImgErr] = useState(false);
  const { carPhotoSize } = usePrefs();
  const completion = calcBuildCompletion(vehicle.modifications);
  const installedValue = vehicle.modifications
    .filter(m => m.status === "INSTALLED")
    .reduce((s, m) => s + (m.price ?? 0), 0);

  const hasPhoto = vehicle.photoUrl && !imgErr;

  const card = (
      <div className="rounded-2xl border border-border/60 bg-card overflow-hidden hover:-translate-y-0.5 hover:shadow-xl hover:shadow-black/25 hover:border-theme/30 transition-all duration-200">
        {/* Photo / hero */}
        <div className={`relative ${CAR_PHOTO_CLASS.dashboard[carPhotoSize]} overflow-hidden bg-secondary transition-[height] duration-200`}>
          {hasPhoto ? (
            vehicle.photoUrl!.startsWith("data:") ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={vehicle.photoUrl!}
                alt=""
                className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                onError={() => setImgErr(true)}
              />
            ) : (
              <Image
                src={vehicle.photoUrl!}
                alt=""
                fill
                className="object-cover group-hover:scale-105 transition-transform duration-500"
                onError={() => setImgErr(true)}
              />
            )
          ) : (
            <div className="absolute inset-0 bg-gradient-to-br from-secondary to-theme/8 flex flex-col items-center justify-center gap-2">
              <Car className="w-12 h-12 text-muted-foreground/15" />
              {vehicle.trim && (
                <span className="text-xs text-muted-foreground/30 font-medium">{vehicle.trim}</span>
              )}
            </div>
          )}
          {/* Bottom fade */}
          <div className="absolute inset-x-0 bottom-0 h-24 bg-gradient-to-t from-card via-card/40 to-transparent" />
          {/* Completion badge */}
          <div className="absolute top-3 right-3 px-2.5 py-1 rounded-full text-xs font-bold bg-black/50 backdrop-blur-sm text-white border border-white/10">
            {completion}%
          </div>
          {/* Name overlaid at bottom of photo */}
          <div className="absolute bottom-0 left-0 right-0 px-4 pb-3">
            <h3 className="font-bold text-base leading-tight truncate drop-shadow-sm">
              {vehicle.name || `${vehicle.year} ${vehicle.make} ${vehicle.model}`}
            </h3>
            <p className="text-xs text-muted-foreground truncate">
              {vehicle.name
                ? `${vehicle.year} ${vehicle.make} ${vehicle.model}`
                : vehicle.trim || ""}
            </p>
          </div>
        </div>

        {/* Stats */}
        <div className="px-4 pt-3 pb-4">
          <Progress value={completion} className="h-1.5 mb-4" />
          <div className="grid grid-cols-3 gap-2 mb-4 text-center">
            <div>
              <p className="text-[11px] text-muted-foreground leading-none mb-1">Mods</p>
              <p className="text-sm font-bold tabular-nums">{vehicle._count.modifications}</p>
            </div>
            <div>
              <p className="text-[11px] text-muted-foreground leading-none mb-1">Invested</p>
              <p className="text-sm font-bold tabular-nums">{formatCurrency(installedValue)}</p>
            </div>
            <div>
              <p className="text-[11px] text-muted-foreground leading-none mb-1">Services</p>
              <p className="text-sm font-bold tabular-nums">{vehicle._count.maintenanceLogs}</p>
            </div>
          </div>
          <div className="flex items-center gap-1.5 text-theme text-sm font-semibold group-hover:gap-3 transition-all duration-200">
            View Build <ArrowRight className="w-4 h-4" />
          </div>
        </div>
      </div>
  );
  // While rearranging, a card is a drag target, not a link (a drop would otherwise open the car).
  return editing
    ? <div className="block group select-none">{card}</div>
    : <Link href={`/garage/${vehicle.id}`} className="block group">{card}</Link>;
}

// ── Activity timeline ──────────────────────────────────────────────────────────

function ActivityTimeline({ items }: { items: ActivityItem[] }) {
  const shown = items.slice(0, 8);

  return (
    <div>
      <div className="flex items-center gap-2.5 mb-4">
        <div className="w-[3px] h-3.5 rounded-full bg-theme/50" />
        <h2 className="text-xs font-bold text-foreground/60 uppercase tracking-widest">Recent Activity</h2>
      </div>

      {shown.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-10 text-center rounded-xl border border-dashed border-border">
          <Activity className="w-7 h-7 text-muted-foreground/30 mb-2" />
          <p className="text-sm text-muted-foreground">No activity yet — add a mod or log a service.</p>
        </div>
      ) : (
        <div className="rounded-xl border border-border/60 bg-card overflow-hidden divide-y divide-border/40">
          {shown.map((item) => {
            const Icon = ACTIVITY_ICONS[item.type];
            const href = item.vehicleId ? `/garage/${item.vehicleId}` : "/products";
            return (
              <Link key={item.id} href={href}>
                <div className="flex items-center gap-3 px-4 py-3 hover:bg-secondary/40 transition-colors group">
                  <div className={`w-6 h-6 rounded-full flex items-center justify-center shrink-0 ${ACTIVITY_DOT[item.type]}/15`}>
                    <Icon className={`w-3 h-3 ${ACTIVITY_ICON_COLOR[item.type]}`} />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium truncate">{item.text}</p>
                    <p className="text-xs text-muted-foreground truncate">{item.sub}</p>
                  </div>
                  <span className="text-xs text-muted-foreground/50 shrink-0">
                    {new Date(item.createdAt).toLocaleDateString()}
                  </span>
                </div>
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}

// ── Quick links ────────────────────────────────────────────────────────────────

function QuickLinks() {
  return (
    <div>
      <div className="flex items-center gap-2.5 mb-4">
        <div className="w-[3px] h-3.5 rounded-full bg-theme/50" />
        <h2 className="text-xs font-bold text-foreground/60 uppercase tracking-widest">Quick Access</h2>
      </div>
      <div className="grid grid-cols-2 gap-3">
        {QUICK_LINKS.map(({ href, icon: Icon, label, desc }) => (
          <Link key={href} href={href}>
            <div className="flex flex-col gap-2 p-4 rounded-xl border border-border/60 bg-card hover:border-theme/30 hover:-translate-y-px hover:shadow-lg hover:shadow-black/20 transition-all duration-200 group h-full">
              <div className="w-8 h-8 rounded-lg bg-theme/10 flex items-center justify-center">
                <Icon className="w-4 h-4 text-theme" />
              </div>
              <div>
                <p className="text-sm font-semibold">{label}</p>
                <p className="text-xs text-muted-foreground leading-snug mt-0.5">{desc}</p>
              </div>
            </div>
          </Link>
        ))}
      </div>
    </div>
  );
}
