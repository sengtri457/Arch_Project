// Deno Edge Function for Bakong KHQR Webhook integration
// Serves at: https://<your-project-ref>.supabase.co/functions/v1/bakong-webhook
// Reference: archtipsbox_supabase_setup.md

import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.39.0";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
};

async function activateAndNotify(
  supabaseAdmin: any,
  tx: any,
  billNumber: string,
) {
  // Activate subscription if plan_id is present
  if (tx.plan_id) {
    const { data: planRow } = await supabaseAdmin
      .from("subscription_plans")
      .select("name, plan_code, billing_interval")
      .eq("plan_id", tx.plan_id)
      .maybeSingle();

    const startDate = new Date();
    const endDate = new Date(startDate);
    if (planRow?.billing_interval === "yearly") {
      endDate.setFullYear(startDate.getFullYear() + 1);
    } else {
      endDate.setMonth(startDate.getMonth() + 1);
    }

    const { error: subscriptionError } = await supabaseAdmin
      .from("user_subscriptions")
      .upsert(
        {
          user_id: tx.user_id,
          plan_id: tx.plan_id,
          status: "active",
          current_period_start: startDate.toISOString(),
          current_period_end: endDate.toISOString(),
          last_transaction_id: tx.transaction_id || tx.id,
        },
        { onConflict: "user_id" },
      );

    if (subscriptionError) {
      throw new Error(
        `Failed to save subscription: ${subscriptionError.message}`,
      );
    }
    console.log(
      `Successfully activated ${planRow?.plan_code || tx.plan_id} subscription for user ${tx.user_id}`,
    );
  }

  // Activate direct course purchase enrollment
  if (tx.course_id) {
    const { error: enrollmentError } = await supabaseAdmin
      .from("course_enrollments")
      .upsert(
        {
          student_id: tx.user_id,
          course_id: tx.course_id,
          status: "active",
          enrolled_at: new Date().toISOString(),
        },
        { onConflict: "student_id,course_id" },
      );

    if (enrollmentError) {
      throw new Error(
        `Failed to activate course enrollment: ${enrollmentError.message}`,
      );
    }
    console.log(
      `Successfully enrolled user ${tx.user_id} in course ${tx.course_id}`,
    );
  }

  // Upgrade profile role to student while preserving admin and instructor roles
  const { data: currentProfile } = await supabaseAdmin
    .from("profiles")
    .select("role, full_name")
    .eq("id", tx.user_id)
    .maybeSingle();

  if (
    currentProfile &&
    currentProfile.role !== "admin" &&
    currentProfile.role !== "instructor"
  ) {
    const { error: profileError } = await supabaseAdmin
      .from("profiles")
      .update({ role: "student" })
      .eq("id", tx.user_id);

    if (profileError) {
      console.error(
        `Warning: Failed to update user profile role: ${profileError.message}`,
      );
    }
  }

  // Increment promo code redemptions count once if applied
  if (tx.promo_code) {
    const { data: promoData, error: promoSelectError } = await supabaseAdmin
      .from("promo_codes")
      .select("redemptions_count")
      .eq("code", tx.promo_code)
      .single();

    if (!promoSelectError && promoData) {
      const { error: promoUpdateError } = await supabaseAdmin
        .from("promo_codes")
        .update({
          redemptions_count: (promoData.redemptions_count || 0) + 1,
        })
        .eq("code", tx.promo_code);

      if (promoUpdateError) {
        console.error(
          `Warning: Failed to increment promo redemptions: ${promoUpdateError.message}`,
        );
      }
    }
  }

  // Sync pending_enrollments and send receipt email + Telegram alert
  try {
    const resendKey = Deno.env.get("RESEND_API_KEY");
    const { data: userData } = await supabaseAdmin.auth.admin.getUserById(
      tx.user_id,
    );
    const to = userData?.user?.email ?? null;
    const origin = (Deno.env.get("SITE_URL") || "").replace(/\/$/, "");

    if (to && tx.course_id) {
      await supabaseAdmin
        .from("pending_enrollments")
        .update({
          status: "completed",
          transaction_reference: billNumber,
          updated_at: new Date().toISOString(),
        })
        .eq("email", to.toLowerCase())
        .eq("course_id", tx.course_id)
        .eq("status", "pending");
    }

    let itemName = "Your purchase";
    let cta = origin ? `${origin}/dashboard` : "";
    if (tx.course_id) {
      const { data: course } = await supabaseAdmin
        .from("courses")
        .select("title, slug")
        .eq("course_id", tx.course_id)
        .single();
      itemName = course?.title || "Course enrollment";
      if (origin && course?.slug) {
        cta = `${origin}/courses/${course.slug}`;
      }
    } else if (tx.plan_id) {
      const { data: plan } = await supabaseAdmin
        .from("subscription_plans")
        .select("name")
        .eq("plan_id", tx.plan_id)
        .single();
      itemName = `${plan?.name || "Subscription"} plan`;
    }

    if (resendKey && to) {
      await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${resendKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          from:
            Deno.env.get("EMAIL_FROM") ||
            "Archtipsbox <onboarding@resend.dev>",
          to: [to],
          subject: `Payment confirmed - ${itemName}`,
          html: `<div style="font-family:sans-serif;padding:24px;background:#09090b;color:#e4e4e7;border-radius:12px;">
            <h2 style="color:#9ACD32;margin-top:0;">ARCHTIPSBOX</h2>
            <p>Payment confirmed for <strong>${itemName}</strong> ($${Number(tx.amount).toFixed(2)} USD).</p>
            <p>Reference: <code>${billNumber}</code></p>
            ${cta ? `<a href="${cta}" style="background:#9ACD32;color:#000;font-weight:bold;padding:12px 24px;border-radius:8px;text-decoration:none;display:inline-block;">Open my dashboard</a>` : ""}
          </div>`,
        }),
      });
    }

    const customerName = currentProfile?.full_name || "Student";
    const telegramToken = Deno.env.get("TELEGRAM_TOKEN");
    const telegramChatId = Deno.env.get("CHAT_ID");

    if (telegramToken && telegramChatId) {
      try {
        let formattedDate = tx.completed_at || new Date().toISOString();
        try {
          const dateObj = new Date(formattedDate);
          if (!isNaN(dateObj.getTime())) {
            formattedDate = dateObj.toLocaleDateString("en-US", {
              year: "numeric",
              month: "long",
              day: "numeric",
            });
          }
        } catch (_) {}

        const invoiceText = `
<b>🧾 INVOICE #${billNumber}</b>
-----------------------------------
<b>Status:</b> ✅ Paid
<b>Date:</b> ${formattedDate}
<b>Payment Method:</b> ${tx.payment_method || "bakong_khqr"} (Webhook)

<b>Billed To:</b>
${customerName}
${to || "N/A"}

<b>Items:</b>
• 1x ${itemName} — $${Number(tx.amount).toFixed(2)} USD
${tx.promo_code ? `• Promo Code: <code>${tx.promo_code}</code>` : ""}
-----------------------------------
<b>Total Paid: $${Number(tx.amount).toFixed(2)} USD</b>
`.trim();

        const tgResponse = await fetch(
          `https://api.telegram.org/bot${telegramToken}/sendMessage`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              chat_id: telegramChatId,
              text: invoiceText,
              parse_mode: "HTML",
            }),
          },
        );

        if (!tgResponse.ok) {
          const tgErrText = await tgResponse.text().catch(() => "");
          console.error(
            `Warning: Failed to send Telegram message: ${tgResponse.status} - ${tgErrText}`,
          );
        }
      } catch (tgErr) {
        console.error("Warning: Error sending Telegram notification:", tgErr);
      }
    }
  } catch (emailErr) {
    console.error(`Warning: Fulfillment notifications failed:`, emailErr);
  }
}

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    // 1. Parse raw request body
    const bodyText = await req.text();
    const payload = JSON.parse(bodyText);

    console.log("Received Bakong webhook payload:", payload);

    // 2. Strict HMAC SHA-256 signature verification
    const signature =
      req.headers.get("x-bakong-signature") || payload.signature;
    const webhookSecret = Deno.env.get("BAKONG_WEBHOOK_SECRET");

    if (!webhookSecret) {
      console.error("Missing BAKONG_WEBHOOK_SECRET environment variable.");
      return new Response(
        JSON.stringify({ success: false, message: "Configuration Error" }),
        {
          status: 500,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        },
      );
    }

    const encoder = new TextEncoder();
    const key = await crypto.subtle.importKey(
      "raw",
      encoder.encode(webhookSecret),
      { name: "HMAC", hash: "SHA-256" },
      false,
      ["verify"],
    );
    const verified = await crypto.subtle.verify(
      "HMAC",
      key,
      hexToBytes(signature),
      encoder.encode(bodyText),
    );

    if (!verified) {
      console.warn("Invalid webhook signature.");
      return new Response(
        JSON.stringify({ success: false, message: "Unauthorized Signature" }),
        {
          status: 401,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        },
      );
    }

    const supabaseAdmin = createClient(
      Deno.env.get("SUPABASE_URL") ?? "",
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "",
      { auth: { persistSession: false } },
    );

    const { status, external_ref, billNumber } = payload;

    if (!billNumber || !status) {
      return new Response(
        JSON.stringify({
          success: false,
          message: "Missing required payload parameters",
        }),
        {
          status: 400,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        },
      );
    }

    const isSuccess = status === "SUCCESS" || status === "completed";

    // 3. Option A primary lookup: khqr_checkout_sessions
    const { data: khqrSession, error: sessionErr } = await supabaseAdmin
      .from("khqr_checkout_sessions")
      .select("*")
      .eq("bill_number", billNumber)
      .maybeSingle();

    if (sessionErr && sessionErr.code !== "42P01" && sessionErr.code !== "PGRST205") {
      throw new Error(`Failed to query checkout session: ${sessionErr.message}`);
    }

    if (khqrSession) {
      if (khqrSession.status === "completed") {
        return new Response(
          JSON.stringify({
            success: true,
            message: "Transaction already processed",
          }),
          {
            status: 200,
            headers: { ...corsHeaders, "Content-Type": "application/json" },
          },
        );
      }

      if (!isSuccess) {
        await supabaseAdmin
          .from("khqr_checkout_sessions")
          .update({ status: "failed" })
          .eq("bill_number", billNumber)
          .eq("status", "awaiting_payment");

        return new Response(
          JSON.stringify({
            success: true,
            message: "Checkout session marked failed",
          }),
          {
            status: 200,
            headers: { ...corsHeaders, "Content-Type": "application/json" },
          },
        );
      }

      const completedAt = new Date().toISOString();
      const { data: claimedSession, error: claimErr } = await supabaseAdmin
        .from("khqr_checkout_sessions")
        .update({ status: "completed", completed_at: completedAt })
        .eq("bill_number", billNumber)
        .eq("status", "awaiting_payment")
        .select("*")
        .maybeSingle();

      if (claimErr) {
        throw new Error(`Failed to claim checkout session: ${claimErr.message}`);
      }

      if (!claimedSession) {
        return new Response(
          JSON.stringify({
            success: true,
            message: "Transaction already processed",
          }),
          {
            status: 200,
            headers: { ...corsHeaders, "Content-Type": "application/json" },
          },
        );
      }

      const { data: insertedTx, error: insertErr } = await supabaseAdmin
        .from("payment_transactions")
        .insert({
          user_id: claimedSession.user_id,
          plan_id: claimedSession.plan_id ?? null,
          course_id: claimedSession.course_id ?? null,
          payment_method: "bakong_khqr",
          bill_number: claimedSession.bill_number,
          amount: claimedSession.amount,
          currency: claimedSession.currency || "USD",
          khqr_payload: claimedSession.khqr_payload,
          external_tx_hash: external_ref || null,
          payment_status: "completed",
          completed_at: completedAt,
          promo_code: claimedSession.promo_code ?? null,
        })
        .select("*")
        .single();

      if (insertErr) {
        if (insertErr.code === "23505") {
          return new Response(
            JSON.stringify({
              success: true,
              message: "Transaction already processed",
            }),
            {
              status: 200,
              headers: { ...corsHeaders, "Content-Type": "application/json" },
            },
          );
        }
        await supabaseAdmin
          .from("khqr_checkout_sessions")
          .update({ status: "awaiting_payment", completed_at: null })
          .eq("bill_number", billNumber)
          .eq("status", "completed");
        throw new Error(`Failed to insert completed transaction: ${insertErr.message}`);
      }

      await activateAndNotify(supabaseAdmin, insertedTx, billNumber);

      return new Response(
        JSON.stringify({
          success: true,
          message: "Webhook processed successfully",
        }),
        {
          status: 200,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        },
      );
    }

    // 4. Legacy fallback lookup: public.payment_transactions
    const { data: dbTx, error: selectError } = await supabaseAdmin
      .from("payment_transactions")
      .select("*")
      .eq("bill_number", billNumber)
      .single();

    if (selectError || !dbTx) {
      console.error(
        `Transaction not found in DB for bill number: ${billNumber}`,
        selectError,
      );
      return new Response(
        JSON.stringify({
          success: false,
          message: "Transaction Record Not Found",
        }),
        {
          status: 404,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        },
      );
    }

    if (dbTx.payment_status === "completed") {
      return new Response(
        JSON.stringify({
          success: true,
          message: "Transaction already processed",
        }),
        {
          status: 200,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        },
      );
    }

    if (!isSuccess) {
      await supabaseAdmin
        .from("payment_transactions")
        .update({
          payment_status: "failed",
          external_tx_hash: external_ref || null,
        })
        .eq("bill_number", billNumber)
        .eq("payment_status", "pending");

      return new Response(
        JSON.stringify({
          success: true,
          message: "Webhook processed successfully",
        }),
        {
          status: 200,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        },
      );
    }

    const completedAt = new Date().toISOString();
    const { data: claimedTx, error: updateTxError } = await supabaseAdmin
      .from("payment_transactions")
      .update({
        payment_status: "completed",
        external_tx_hash: external_ref || null,
        completed_at: completedAt,
      })
      .eq("bill_number", billNumber)
      .eq("payment_status", "pending")
      .select("*")
      .maybeSingle();

    if (updateTxError) {
      throw new Error(`Failed to update transaction: ${updateTxError.message}`);
    }

    if (!claimedTx) {
      return new Response(
        JSON.stringify({
          success: true,
          message: "Transaction already processed",
        }),
        {
          status: 200,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        },
      );
    }

    await activateAndNotify(supabaseAdmin, claimedTx, billNumber);

    return new Response(
      JSON.stringify({
        success: true,
        message: "Webhook processed successfully",
      }),
      {
        status: 200,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      },
    );
  } catch (error: any) {
    console.error("Error processing webhook request:", error);
    return new Response(
      JSON.stringify({
        success: false,
        message: error.message || "Internal Server Error",
      }),
      {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      },
    );
  }
});

function hexToBytes(hex: string | null | undefined): Uint8Array {
  if (!hex) return new Uint8Array(0);
  const bytes = new Uint8Array(hex.length / 2);
  for (let c = 0; c < hex.length; c += 2) {
    bytes[c / 2] = parseInt(hex.substring(c, c + 2), 16);
  }
  return bytes;
}
