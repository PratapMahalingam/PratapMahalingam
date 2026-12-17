import { Anchor, Award, BadgeCheck, BedDouble, Bell, Bookmark, Briefcase, Building2, CalendarRange, Check, ChevronRight, Compass, Download, FolderLock, Flag, Globe2, GraduationCap, Home, KanbanSquare, Languages, Landmark, Layers, ListChecks, Mic, Microscope, PlaneTakeoff, RefreshCw, Rocket, Route, Search, Settings, ShieldCheck, Ship, Sparkles, Telescope, TrendingUp, User, X, Plus, Trash2, Undo2, ExternalLink, Volume2, VolumeX, Pause, Play, RotateCcw, Square, Send, ChevronDown, Upload, FileText, Clock, MapPin, AlertTriangle, Info, Scale, ArrowLeft, Sun, Moon, Wifi, WifiOff, Link2, Cat, Minimize2, Maximize2, Filter, Save, CircleDot, Eye, Calculator, Wallet, Plane, Wrench, Heart } from "lucide-react";
import type { LucideProps } from "lucide-react";

const MAP = { Anchor, Award, BadgeCheck, BedDouble, Bell, Bookmark, Briefcase, Building2, CalendarRange, Check, ChevronRight, Compass, Download, FolderLock, Flag, Globe2, GraduationCap, Home, KanbanSquare, Languages, Landmark, Layers, ListChecks, Mic, Microscope, PlaneTakeoff, RefreshCw, Rocket, Route, Search, Settings, ShieldCheck, Ship, Sparkles, Telescope, TrendingUp, User, X, Plus, Trash2, Undo2, ExternalLink, Volume2, VolumeX, Pause, Play, RotateCcw, Square, Send, ChevronDown, Upload, FileText, Clock, MapPin, AlertTriangle, Info, Scale, ArrowLeft, Sun, Moon, Wifi, WifiOff, Link2, Cat, Minimize2, Maximize2, Filter, Save, CircleDot, Eye, Calculator, Wallet, Plane, Wrench, Heart };
export type IconName = keyof typeof MAP;
export function Icon({ name, size = 18, ...p }: { name: IconName | string; size?: number } & LucideProps) {
  const C = (MAP as Record<string, typeof Anchor>)[name] ?? CircleDot;
  return <C size={size} strokeWidth={1.8} aria-hidden {...p} />;
}
