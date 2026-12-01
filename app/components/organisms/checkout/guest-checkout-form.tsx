"use client";

import { captureClientEvent } from "@/app/lib/posthog-capture";
import { POSTHOG_EVENTS } from "@/app/lib/posthog-events";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";

import { zodResolver } from "@hookform/resolvers/zod";
import { CircleCheckIcon, Loader2Icon } from "lucide-react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";

import Heading from "@/app/components/atoms/heading";
import NewsOptInField from "@/app/components/form/fields/news-opt-in";
import PhoneInput from "@/app/components/form/fields/phone";
import TextInput from "@/app/components/form/fields/text";
import { guestCheckoutContactSchema } from "@/app/components/form/input-validators";
import { useCheckoutTotal } from "@/app/components/organisms/checkout/checkout-total-context";
import { Button } from "@/app/components/ui/button";
import { Card, CardContent } from "@/app/components/ui/card";
import { Form } from "@/app/components/ui/form";
import { checkoutGuestCart } from "@/app/lib/cart/actions";
import { storeGuestOrderToken } from "@/app/lib/orders/actions";
import type {
  GuestCartBundle,
  GuestCartItem,
} from "@/app/lib/cart/definitions";
import { toastActionError } from "@/app/lib/errors/action-error";

/** The contact, and "Quiero recibir novedades" (unticked unless ticked). */
const guestFormSchema = guestCheckoutContactSchema.extend({
  newsOptIn: z.boolean(),
});
type GuestFormValues = z.infer<typeof guestFormSchema>;

type GuestCheckoutFormProps = {
  guestItems: GuestCartItem[];
  guestBundles?: GuestCartBundle[];
  /** A cart problem that must be fixed before confirming. */
  blockingMessage?: string | null;
  /** The server refused the order; the cart on screen may be out of date. */
  onRefused?: () => void;
};

export function GuestCheckoutForm({
  guestItems,
  guestBundles = [],
  blockingMessage = null,
  onRefused,
}: GuestCheckoutFormProps) {
  const router = useRouter();
  const expectedTotal = useCheckoutTotal();
  const isSubmittingRef = useRef(false);
  const [loading, setLoading] = useState(false);

  const form = useForm<GuestFormValues>({
    resolver: zodResolver(guestFormSchema),
    defaultValues: { name: "", email: "", phone: "", newsOptIn: false },
  });

  async function handleSubmit(values: GuestFormValues) {
    if (isSubmittingRef.current) return;
    isSubmittingRef.current = true;
    setLoading(true);

    try {
      const result = await checkoutGuestCart(
        guestItems.map((i) => ({
          lineKey: i.lineKey,
          productId: i.productId,
          productVariantId: i.productVariantId,
          quantity: i.quantity,
        })),
        values.name,
        values.email,
        values.phone,
        guestBundles.map((bundle) => ({
          lineKey: bundle.lineKey,
          bundleId: bundle.bundleId,
          bundleVersion: bundle.bundleVersion,
          quantity: bundle.quantity,
          selections: bundle.selections,
        })),
        { newsOptIn: values.newsOptIn },
        expectedTotal,
      );

      if (result.success && result.orderId && result.guestOrderToken) {
        captureClientEvent(POSTHOG_EVENTS.ORDER_PLACED, {
          order_id: result.orderId,
          is_guest: true,
        });
        await storeGuestOrderToken(result.orderId, result.guestOrderToken);
        router.push(`/orders/${result.orderId}/payment`);
      } else {
        toast.error(result.message);
        onRefused?.();
        setLoading(false);
        isSubmittingRef.current = false;
      }
    } catch (error) {
      toastActionError(error, "Error al procesar el pedido. Intenta de nuevo.");
      setLoading(false);
      isSubmittingRef.current = false;
    }
  }

  return (
    <Card>
      <CardContent className="p-6">
        <Heading level={4} className="mb-4">
          Tus datos de contacto
        </Heading>
        <Form {...form}>
          <form
            onSubmit={form.handleSubmit(handleSubmit)}
            className="flex flex-col gap-4"
          >
            <TextInput
              name="name"
              label="Nombre completo"
              placeholder="Tu nombre"
              autoComplete="name"
              type="text"
            />

            <TextInput
              name="email"
              label="Correo electrónico"
              placeholder="tu@email.com"
              autoComplete="email"
              type="email"
            />
            <PhoneInput name="phone" label="Número de teléfono" />
            <NewsOptInField control={form.control} name="newsOptIn" />

            {blockingMessage && (
              <p
                role="alert"
                className="rounded-lg border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive"
              >
                {blockingMessage} Revisalo en el carrito antes de confirmar.
              </p>
            )}

            <div className="fixed bottom-app-chrome left-0 right-0 bg-background border-t px-4 py-4 z-40 md:static md:border-0 md:px-0 md:py-0 md:bg-transparent">
              <Button
                type="submit"
                disabled={loading || !!blockingMessage}
                className="w-full bg-primary hover:bg-primary/90"
                size="lg"
              >
                {loading ? (
                  <span className="flex items-center gap-2">
                    <Loader2Icon className="w-4 h-4 animate-spin" />
                    Procesando...
                  </span>
                ) : (
                  <span className="flex items-center gap-2">
                    <CircleCheckIcon className="w-4 h-4" />
                    Confirmar pedido
                  </span>
                )}
              </Button>
            </div>
          </form>
        </Form>
      </CardContent>
    </Card>
  );
}
