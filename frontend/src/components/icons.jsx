import React, {forwardRef} from 'react';
import {
  Warning, ArrowFatLineUp, ArrowDownLeft as PArrowDownLeft, ArrowLeft as PArrowLeft, ArrowsLeftRight, ArrowRight as PArrowRight, ArrowUpRight as PArrowUpRight,
  Bell as PBell, Buildings, ChartLineUp, Check as PCheck, CheckCircle as PCheckCircle, CaretDown, CaretLeft, CaretRight, XCircle, SealCheck, Clock as PClock,
  Copy as PCopy, ArrowElbowDownLeft, Database as PDatabase, DownloadSimple, Eye as PEye, EyeSlash, FileText as PFileText, HandCoins as PHandCoins,
  Handshake as PHandshake, ClockCounterClockwise, Key, SquaresFour, Lifebuoy, LockKey, SignOut, Envelope, EnvelopeOpen, List, Monitor as PMonitor, Devices,
  Moon as PMoon, Plus as PPlus, Printer as PPrinter, Receipt, Scan, MagnifyingGlass, FileX, PaperPlaneTilt, GearSix, ShieldWarning, ShieldCheck as PShieldCheck,
  Question, DeviceMobile, Sun as PSun, Tag, Truck as PTruck, UsersThree, Wallet as PWallet, X as PX, Storefront as PStorefront, Translate as PTranslate,
  Coins as PCoins, CashRegister as PCashRegister, ArrowSquareOut as PExternalLink, MapPin as PMapPin, Phone as PPhone, Envelope as PEnvelope,
  Sparkle as PSparkle, Info as PInfo, WarningCircle as PWarningCircle, Robot as PRobot, Cube as PCube, FileMagnifyingGlass as PFileSearch,
  ArrowClockwise as PArrowClockwise, CloudWarning as PCloudWarning, ClipboardText as PClipboardText, Gauge as PGauge, Bank as PBank,
  Megaphone as PMegaphone, Package as PPackage, PiggyBank as PPiggyBank, ShoppingCart as PShoppingCart, Users as PUsers, Tray as PTray,
  Camera as PCamera, Trash as PTrash, Prohibit as PProhibit, Checks as PChecks, Circle as PCircle, FileText as PFileTextAlt, Lock as PLock,
  Minus as PMinus, ArrowCounterClockwise as PArrowCounterClockwise, Warehouse as PWarehouse, EnvelopeOpen as PEnvelopeOpen,
  User as PUserRound, Snowflake as PRefrigerator, Building as PBuilding, TreeStructure as PFolderTree, MapTrifold as PRoute,
  AddressBook as PContactRound, CalendarBlank as PCalendar
} from '@phosphor-icons/react';

// Единый набор иконок интерфейса — Phosphor Icons (MIT).
// Имена сохранены прежними, поэтому страницы импортируют иконки по смыслу, а не по библиотеке.
// Duotone — для навигации и смысловых иконок, bold — для мелких служебных значков (стрелки, галочки, крестики).
function make(Icon, weight, name) {
  const Component = forwardRef(({size = 22, strokeWidth, weight: own, ...props}, ref) => <Icon ref={ref} size={size} weight={own || weight} {...props}/>);
  Component.displayName = name;
  return Component;
}
const duo = (Icon, name) => make(Icon, 'duotone', name);
const bold = (Icon, name) => make(Icon, 'bold', name);

export const AlertTriangle = duo(Warning, 'AlertTriangle');
export const ArrowBigUpDash = bold(ArrowFatLineUp, 'ArrowBigUpDash');
export const ArrowDownLeft = bold(PArrowDownLeft, 'ArrowDownLeft');
export const ArrowLeft = bold(PArrowLeft, 'ArrowLeft');
export const ArrowLeftRight = duo(ArrowsLeftRight, 'ArrowLeftRight');
export const ArrowRight = bold(PArrowRight, 'ArrowRight');
export const ArrowUpRight = bold(PArrowUpRight, 'ArrowUpRight');
export const Bell = duo(PBell, 'Bell');
export const Building2 = duo(Buildings, 'Building2');
export const ChartNoAxesCombined = duo(ChartLineUp, 'ChartNoAxesCombined');
export const Check = bold(PCheck, 'Check');
export const CheckCircle = duo(PCheckCircle, 'CheckCircle');
export const ChevronDown = bold(CaretDown, 'ChevronDown');
export const ChevronLeft = bold(CaretLeft, 'ChevronLeft');
export const ChevronRight = bold(CaretRight, 'ChevronRight');
export const CircleX = duo(XCircle, 'CircleX');
export const ClipboardCheck = duo(SealCheck, 'ClipboardCheck');
export const Clock = duo(PClock, 'Clock');
export const Copy = duo(PCopy, 'Copy');
export const CornerDownLeft = bold(ArrowElbowDownLeft, 'CornerDownLeft');
export const Database = duo(PDatabase, 'Database');
export const Download = bold(DownloadSimple, 'Download');
export const Eye = duo(PEye, 'Eye');
export const EyeOff = duo(EyeSlash, 'EyeOff');
export const FileText = duo(PFileText, 'FileText');
export const HandCoins = duo(PHandCoins, 'HandCoins');
export const Handshake = duo(PHandshake, 'Handshake');
export const History = duo(ClockCounterClockwise, 'History');
export const KeyRound = duo(Key, 'KeyRound');
export const LayoutDashboard = duo(SquaresFour, 'LayoutDashboard');
export const LifeBuoy = duo(Lifebuoy, 'LifeBuoy');
export const LockKeyhole = duo(LockKey, 'LockKeyhole');
export const LogOut = duo(SignOut, 'LogOut');
export const Mail = duo(Envelope, 'Mail');
export const MailCheck = duo(EnvelopeOpen, 'MailCheck');
export const Menu = bold(List, 'Menu');
export const Monitor = duo(PMonitor, 'Monitor');
export const MonitorSmartphone = duo(Devices, 'MonitorSmartphone');
export const Moon = duo(PMoon, 'Moon');
export const Plus = bold(PPlus, 'Plus');
export const Printer = duo(PPrinter, 'Printer');
export const ReceiptText = duo(Receipt, 'ReceiptText');
export const ScanLine = duo(Scan, 'ScanLine');
export const Search = bold(MagnifyingGlass, 'Search');
export const SearchX = duo(FileX, 'SearchX');
export const Send = duo(PaperPlaneTilt, 'Send');
export const Settings = duo(GearSix, 'Settings');
export const ShieldAlert = duo(ShieldWarning, 'ShieldAlert');
export const ShieldCheck = duo(PShieldCheck, 'ShieldCheck');
export const ShieldQuestion = duo(Question, 'ShieldQuestion');
export const Smartphone = duo(DeviceMobile, 'Smartphone');
export const Sun = duo(PSun, 'Sun');
export const Tags = duo(Tag, 'Tags');
export const Truck = duo(PTruck, 'Truck');
export const UsersRound = duo(UsersThree, 'UsersRound');
export const Wallet = duo(PWallet, 'Wallet');
export const X = bold(PX, 'X');
export const Storefront = duo(PStorefront, 'Storefront');
export const Translate = duo(PTranslate, 'Translate');
export const Coins = duo(PCoins, 'Coins');
export const CashRegister = duo(PCashRegister, 'CashRegister');
export const ExternalLink = bold(PExternalLink, 'ExternalLink');
export const MapPin = duo(PMapPin, 'MapPin');
export const Phone = duo(PPhone, 'Phone');
export const Sparkles = duo(PSparkle, 'Sparkles');
export const Info = duo(PInfo, 'Info');
export const CircleAlert = duo(PWarningCircle, 'CircleAlert');
export const Bot = duo(PRobot, 'Bot');
export const Boxes = duo(PCube, 'Boxes');
export const FileSearch = duo(PFileSearch, 'FileSearch');
export const RefreshCw = bold(PArrowClockwise, 'RefreshCw');
export const ServerCrash = duo(PCloudWarning, 'ServerCrash');
export const BadgeCheck = duo(SealCheck, 'BadgeCheck');
export const ClipboardList = duo(PClipboardText, 'ClipboardList');
export const Gauge = duo(PGauge, 'Gauge');
export const Landmark = duo(PBank, 'Landmark');
export const Calendar = duo(PCalendar, 'Calendar');
export const Megaphone = duo(PMegaphone, 'Megaphone');
export const Package = duo(PPackage, 'Package');
export const PiggyBank = duo(PPiggyBank, 'PiggyBank');
export const ShoppingCart = duo(PShoppingCart, 'ShoppingCart');
export const Users = duo(PUsers, 'Users');
export const Inbox = duo(PTray, 'Inbox');
export const Camera = duo(PCamera, 'Camera');
export const Trash2 = duo(PTrash, 'Trash2');
export const Ban = duo(PProhibit, 'Ban');
export const CheckCheck = duo(PChecks, 'CheckCheck');
export const CircleDot = duo(PCircle, 'CircleDot');
export const FilePen = duo(PFileTextAlt, 'FilePen');
export const Lock = duo(PLock, 'Lock');
export const Minus = bold(PMinus, 'Minus');
export const RotateCcw = bold(PArrowCounterClockwise, 'RotateCcw');
export const TriangleAlert = duo(Warning, 'TriangleAlert');
export const Warehouse = duo(PWarehouse, 'Warehouse');
export const UserRound = duo(PUserRound, 'UserRound');
export const Refrigerator = duo(PRefrigerator, 'Refrigerator');
export const Building = duo(PBuilding, 'Building');
export const FolderTree = duo(PFolderTree, 'FolderTree');
export const Store = duo(PStorefront, 'Store');
export const Route = duo(PRoute, 'Route');
export const ContactRound = duo(PContactRound, 'ContactRound');
