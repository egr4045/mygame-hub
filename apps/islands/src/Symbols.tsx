import type { CSSProperties, ReactNode, SVGProps } from 'react';
import { names, type Terrain } from './board';
import type { Build } from './game';

export const landColor: Record<Terrain, string> = {
  wood: '#80b697',
  brick: '#dea48c',
  wool: '#b9cf8a',
  grain: '#ebcc7f',
  ore: '#aab9cc',
  desert: '#e5d7b3',
  gold: '#e3bc69',
  sea: '#c3dcdf',
};
export const resourceStyle = (kind: Terrain) => ({ '--land': landColor[kind] }) as CSSProperties;

// A single printing plate per resource: use the same silhouette at every size.
const resourceArt: Record<Terrain, ReactNode> = {
  wood: (
    <g stroke="#4b4632" strokeWidth="1.7" strokeLinejoin="round">
      <path d="M7 25 26 15c3-2 9 2 9 7 0 2-1 4-3 5L14 38Z" fill="#94633e" />
      <ellipse
        cx="10.6"
        cy="31.5"
        rx="6"
        ry="7.5"
        transform="rotate(-27 10.6 31.5)"
        fill="#eac88a"
      />
      <path d="m18 27 16-9c4-2 10 3 10 8 0 2-1 4-3 5L24 41Z" fill="#a16f45" />
      <ellipse cx="20.7" cy="34" rx="6" ry="7" transform="rotate(-27 20.7 34)" fill="#eed092" />
      <path d="m12 18 18-10c4-2 10 2 10 7 0 3-1 4-3 5L20 30Z" fill="#b28150" />
      <ellipse cx="16" cy="23.5" rx="6.1" ry="7.1" transform="rotate(-27 16 23.5)" fill="#f3d9a0" />
      <path
        d="m23 19 10-6m-5 16 9-5M14 22q3-3 5 3m-11 5q2-2 4 2m7 1q2-2 4 2"
        fill="none"
        stroke="#715437"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
    </g>
  ),
  brick: (
    <g stroke="#714335" strokeWidth="1.7" strokeLinejoin="round">
      <path d="m4 27 13-7 14 6-13 8Z" fill="#e9a47f" />
      <path d="m4 27 14 7v7L4 34Z" fill="#ba6c50" />
      <path d="m18 34 13-8v7l-13 8Z" fill="#8f503f" />
      <path d="m20 25 13-8 12 6-13 9Z" fill="#eda885" />
      <path d="m20 25 12 7v7l-12-7Z" fill="#c47858" />
      <path d="m32 32 13-9v7l-13 9Z" fill="#92503e" />
      <path d="m9 17 18-10 13 6-19 11Z" fill="#f9bd96" />
      <path d="m9 17 12 7v8L9 25Z" fill="#cd7e5d" />
      <path d="m21 24 19-11v8L21 32Z" fill="#a25e47" />
    </g>
  ),
  wool: (
    <g stroke="#435243" strokeWidth="1.8" strokeLinejoin="round" strokeLinecap="round">
      <path d="M13 29v8m8-6v8m9-10v7" stroke="#445043" strokeWidth="3.6" />
      <path
        d="M8 26c-5-3-3-9 1-10-1-5 5-9 9-6 3-5 10-4 12 0 5-2 11 2 10 8 2 5-2 10-6 11-2 6-9 7-13 4-4 4-11 1-11-3-3 0-5-2-2-4Z"
        fill="#faf7e9"
      />
      <path d="M34 16q5-2 7 3l2 5q0 4-4 4l-6-4-1-6Z" fill="#666859" />
      <path d="M34 16q-5-6-7-2 0 4 6 6Z" fill="#8a8872" />
      <circle cx="37.5" cy="20" r="1.1" fill="#fff9db" stroke="none" />
      <path d="M12 19q2-4 5-4m4-1q3-3 6 0" fill="none" stroke="#c1c6ac" />
    </g>
  ),
  grain: (
    <g stroke="#806128" strokeWidth="1.55" strokeLinejoin="round" strokeLinecap="round">
      <path d="M13 41q9-14 14-29M20 41q10-11 17-28M10 36l7-21" fill="none" strokeWidth="2.2" />
      <g fill="#e5a944">
        <path d="M23 27q-9-2-8-12 8 3 8 12Zm4-8q-8-2-7-10 7 2 7 10Z" />
        <path d="M19 34q-9-3-9-11 9 3 9 11Z" />
      </g>
      <g fill="#f7cf67">
        <path d="M23 27q0-9 11-11-2 10-11 11Zm4-8q-1-9 9-12 0 9-9 12Zm-8 15q1-9 11-10-2 9-11 10Zm9-22q-2-6 3-11 4 7-3 11Z" />
      </g>
      <path
        d="M30 30q-5-4-3-9 6 3 3 9Zm2-1q2-7 9-8-2 7-9 8Zm3-8q-1-8 5-11 2 7-5 11Z"
        fill="#e8b44e"
      />
    </g>
  ),
  ore: (
    <g stroke="#414f60" strokeWidth="1.65" strokeLinejoin="round">
      <path d="m4 30 5-13 11-3 9 12-7 11Z" fill="#7e8d9f" />
      <path d="m4 30 11-5 5-11 9 12-7 11Z" fill="#637485" />
      <path d="m9 17 11-3-5 11-11 5Z" fill="#bac5d0" />
      <path d="m18 28 5-17 11-4 8 15-7 13Z" fill="#8496a9" />
      <path d="m23 11 11-4-5 14-11 7Z" fill="#c5cfda" />
      <path d="m29 21 5-14 8 15-7 13Z" fill="#637386" />
      <path d="m14 36 7-9 12 1 4 8-14 5Z" fill="#91a2b3" />
      <path d="m21 27 12 1-9 6-10 2Z" fill="#cdd6dc" />
      <path d="m24 34 9-6 4 8-14 5Z" fill="#627284" />
    </g>
  ),
  desert: (
    <g stroke="#9e8453" strokeWidth="1.7" strokeLinejoin="round">
      <path d="M3 32q10-4 16-18 7 0 13 13l7 3 6 4H3Z" fill="#e9ca8b" />
      <path d="m19 14 2 16 11-3Z" fill="#c7a466" />
    </g>
  ),
  gold: (
    <g stroke="#805d29" strokeWidth="1.7" strokeLinejoin="round">
      <path d="m5 31 5-12 10-3 8 10-5 9Z" fill="#dca53b" />
      <path d="m10 19 10-3-4 10-11 5Z" fill="#ffe5a0" />
      <path d="m20 28 4-14 11-5 9 12-6 13-10 4Z" fill="#efb741" />
      <path d="m24 14 11-5-4 14-11 5Z" fill="#ffdf87" />
      <path d="m31 23 13-2-6 13-10 4Z" fill="#c58e30" />
    </g>
  ),
  sea: (
    <path
      d="M6 22q5 4 10 0t10 0t10 0m-24 8q5 4 10 0t10 0"
      stroke="#7ea6ab"
      strokeWidth="2"
      fill="none"
      strokeLinecap="round"
    />
  ),
};
export function ResourceIcon({ kind, ...props }: { kind: Terrain } & SVGProps<SVGSVGElement>) {
  return (
    <svg
      viewBox="0 0 48 48"
      className="resource-icon"
      aria-hidden="true"
      focusable="false"
      data-resource={kind}
      {...props}
    >
      {resourceArt[kind]}
    </svg>
  );
}
export function ResourceBadge({ kind }: { kind: Terrain }) {
  return (
    <span className="resource-badge" title={names[kind]} style={resourceStyle(kind)}>
      <ResourceIcon kind={kind} />
    </span>
  );
}

const symbols = {
  road: (
    <>
      <path d="m3 17 15-9 3 2-15 9Z" fill="currentColor" />
      <path d="m6 19 15-9v3L6 22Z" opacity=".55" fill="currentColor" />
    </>
  ),
  settlement: (
    <g stroke="currentColor" strokeLinejoin="round" strokeWidth="1.5">
      <path d="M2 12 8 4l8-2 6 9v7l-9 5-11-5Z" fill="currentColor" />
      <path d="m8 4 8-2 6 9-9 4Z" fill="white" opacity=".38" stroke="none" />
      <path d="M5 19v-5l4 1v6" fill="white" opacity=".8" stroke="none" />
    </g>
  ),
  city: (
    <g fill="currentColor">
      <path d="M2 18v-8l5-6 5 4V5l4-5 6 5v13l-10 5Z" />
      <path d="m12 5 4-5 6 5-5 5Zm-10 5 5-6 5 4-5 6Z" fill="white" opacity=".35" />
      <path d="M5 19v-5l3 1v6" fill="white" opacity=".8" />
    </g>
  ),
  ship: (
    <>
      <path
        d="M12 2v13M10 4 4 13h6Zm4 1 5 8h-5Z"
        fill="currentColor"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinejoin="round"
      />
      <path d="M2 16h20l-5 5H7Z" fill="currentColor" />
    </>
  ),
  buy: (
    <>
      <rect
        x="3"
        y="6"
        width="12"
        height="15"
        rx="2"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.7"
      />
      <rect x="8" y="2" width="13" height="16" rx="2.4" fill="currentColor" />
      <path d="m14.5 6 1.2 2.8 2.6.7-2.6 1.3-1.2 2.7-1.2-2.7-2.5-1.3 2.5-.7Z" fill="white" />
    </>
  ),
  waves: (
    <>
      <path d="m2 16 6-7 4 3 4-8 6 12Z" fill="currentColor" />
      <path
        d="M2 19q3 2 6 0t6 0t7 0"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
      <circle cx="6" cy="5" r="2" fill="currentColor" />
    </>
  ),
  trophy: (
    <>
      <path
        d="M7 4h10v5q0 6-5 7-5-1-5-7Zm5 12v4m-4 1h8M7 6H3v2q0 4 5 5m9-7h4v2q0 4-5 5"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinejoin="round"
        strokeLinecap="round"
      />
    </>
  ),
  trade: (
    <path
      d="M3 8h17l-4-4m5 12H4l4 4"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  ),
  clock: (
    <g stroke="currentColor" strokeWidth="1.8" fill="none" strokeLinecap="round">
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 7v5l3 2" />
    </g>
  ),
  book: (
    <path
      d="M3 5q5-2 9 1 4-3 9-1v14q-5-2-9 1-4-3-9-1Zm9 1v14"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinejoin="round"
    />
  ),
  anchor: (
    <g
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <circle cx="12" cy="5" r="2" />
      <path d="M12 7v13m-4-9h8M3 14q2 6 9 7 7-1 9-7m0 0v4M3 14v4" />
    </g>
  ),
} satisfies Record<
  Build | 'buy' | 'waves' | 'trophy' | 'trade' | 'clock' | 'book' | 'anchor',
  ReactNode
>;
export function Icon({ name, ...props }: { name: keyof typeof symbols } & SVGProps<SVGSVGElement>) {
  return (
    <svg className="ui-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false" {...props}>
      {symbols[name]}
    </svg>
  );
}

export function RobberIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg
      viewBox="-18 -23 36 44"
      aria-hidden="true"
      focusable="false"
      {...props}
      strokeLinejoin="round"
      strokeLinecap="round"
    >
      <ellipse cy="15" rx="15" ry="4" fill="#283a3b" opacity=".19" />
      <path
        d="M-12 11q2-9 7-14h10q5 4 9 14-11 9-26 0Z"
        fill="#3c5459"
        stroke="#22383e"
        strokeWidth="2"
      />
      <path d="m-4 0 5 4-6 9-4-1Z" fill="#587072" />
      <path
        d="M-10-5q0-9 11-16 9 5 10 16L4 2h-8Z"
        fill="#53676b"
        stroke="#23383c"
        strokeWidth="2"
      />
      <path d="M-7-6q7-7 15-1l-4 7h-7Z" fill="#21343b" />
      <path d="m-3.5-6 2 1m4.5-1 2-1" stroke="#ffdc8d" strokeWidth="2" />
      <path d="m-6 1 11-2 2 4-10 2Z" fill="#a16b51" stroke="#344348" strokeWidth="1.2" />
    </svg>
  );
}
