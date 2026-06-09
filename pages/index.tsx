import Head from "next/head";
import { LedgerApp } from "@/components/ledger-app";

export default function HomePage() {
  return (
    <>
      <Head>
        <title>Ledger</title>
        <meta content="A local-first PWA for tracking income and expenses." name="description" />
        <meta content="Ledger" name="application-name" />
        <meta content="telephone=no" name="format-detection" />
        <meta content="yes" name="mobile-web-app-capable" />
        <meta content="default" name="apple-mobile-web-app-status-bar-style" />
        <meta content="Ledger" name="apple-mobile-web-app-title" />
        <meta content="#f4efe6" name="theme-color" />
        <meta content="width=device-width, initial-scale=1, maximum-scale=1, viewport-fit=cover" name="viewport" />
        <link href="/manifest.webmanifest" rel="manifest" />
        <link href="/icon.svg" rel="icon" type="image/svg+xml" />
        <link href="/apple-touch-icon.svg" rel="apple-touch-icon" />
      </Head>
      <LedgerApp />
    </>
  );
}
