const paths = {
  more: <><circle cx="5" cy="12" r="1.25"/><circle cx="12" cy="12" r="1.25"/><circle cx="19" cy="12" r="1.25"/></>,
  pin: <path d="m14 3 7 7m-8-6-5 6-4 1 9 9 1-4 6-7M9 15l-6 6"/>,
  series: <path d="M4 5h2v15H4zM10 5h2v15h-2zM15 5l3-1 4 15-3 1z"/>,
  trash: <path d="M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7m4-7v7"/> ,
  search: <><circle cx="10" cy="10" r="7" /><path d="m15 15 6 6" /></>,
  settings: <><path d="M3 7h4m4 0h10M3 17h10m4 0h4" /><circle cx="9" cy="7" r="2.5"/><circle cx="15" cy="17" r="2.5"/></>,
  down: <path d="m6 9 6 6 6-6"/>,
  menu: <path d="M3 6h18M3 12h18M3 18h18"/>,
  grid: <path d="M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z"/>,
  list: <path d="M3 5h2m4 0h12M3 12h2m4 0h12M3 19h2m4 0h12"/>,
  write: <><path d="M13 6H6a3 3 0 0 0-3 3v9a3 3 0 0 0 3 3h9a3 3 0 0 0 3-3v-6" /><path d="m10 11 8-8a2.1 2.1 0 0 1 3 3l-8 8-4 1Z" /></>,
  download: <><path d="M12 3v12m-5-5 5 5 5-5M4 16v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3" /></>,
  close: <path d="m6 6 12 12M18 6 6 18" />,
  arrowDown: <><path d="M12 5v14" /><path d="m6 13 6 6 6-6" /></>,
  arrowRight: <><path d="M5 12h14" /><path d="m13 6 6 6-6 6" /></>,
  arrowLeft: <><path d="M19 12H5" /><path d="m11 18-6-6 6-6" /></>,
  upRight: <><path d="M7 17 17 7" /><path d="M7 7h10v10" /></>,
  clock: <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>,
  book: <><path d="M12 6C9 3 5 4 3 5v14c3-1 6-1 9 1 3-2 6-2 9-1V5c-2-1-6-2-9 1Z" /><path d="M12 6v14" /></>,
  home: <><path d="m3 10 9-7 9 7v10h-6v-6H9v6H3Z" /></>,
};

export default function Icon({ name, size = 20, className }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.65"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
      focusable="false"
    >
      {paths[name]}
    </svg>
  );
}
