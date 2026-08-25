import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { z } from "@medusajs/framework/zod"
import subscribeToNewsletterWorkflow from "../../../workflows/newsletter/subscribe-to-newsletter"

const PostNewsletterSignupSchema = z.strictObject({
  email: z.string().email(),
})

export const POST = async (req: MedusaRequest, res: MedusaResponse) => {
  const parsed = PostNewsletterSignupSchema.safeParse(req.body)

  if (!parsed.success) {
    res.status(400).json({ message: "A valid email is required." })
    return
  }

  await subscribeToNewsletterWorkflow(req.scope).run({
    input: { email: parsed.data.email.toLowerCase().trim() },
  })

  res.json({ success: true })
}
