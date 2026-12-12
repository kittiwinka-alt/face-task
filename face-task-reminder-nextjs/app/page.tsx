"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { supabase, isSupabaseConfigured } from "@/lib/supabase";
import AuthView from "@/components/AuthView";

export default function HomePage() {
  const router = useRouter();
  const [checking, setChecking] = useState(true);

  useEffect(() => {
    let mounted = true;

    const checkSession = async () => {
      if (isSupabaseConfigured && supabase) {
        const { data } = await supabase.auth.getSession();
        if (!mounted) return;
        if (data.session) {
          router.replace("/tasks");
          return;
        }
      }
      if (mounted) setChecking(false);
    };

    checkSession();

    const listener =
      isSupabaseConfigured && supabase
        ? supabase.auth.onAuthStateChange((_event, session) => {
            if (session) {
              router.replace("/tasks");
            }
          })
        : null;

    return () => {
      mounted = false;
      listener?.data.subscription.unsubscribe();
    };
  }, [router]);

  if (checking) {
    return (
      <main className="min-h-screen w-full bg-blue-50/30 flex items-center justify-center text-blue-950 text-sm font-bold">
        กำลังตรวจสอบสถานะการเข้าสู่ระบบ...
      </main>
    );
  }

  return <AuthView />;
}