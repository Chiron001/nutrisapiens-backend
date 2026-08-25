import { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { MedusaError } from "@medusajs/framework/utils"
import { z } from "@medusajs/framework/zod"
import createVendorWorkflow, { CreateVendorWorkflowInput } from "../../workflows/marketplace/create-vendor"

export const PostVendorCreateSchema = z.strictObject({
  name: z.string(),
  handle: z.string().optional(),
  logo: z.string().optional(),
  admin: z.strictObject({
    email: z.string(),
    first_name: z.string().optional(),
    last_name: z.string().optional(),
  }),
})

type RequestBody = z.infer<typeof PostVendorCreateSchema>

export const POST = async (req: AuthenticatedMedusaRequest<RequestBody>, res: MedusaResponse) => {
  if (req.auth_context?.actor_id) {
    throw new MedusaError(MedusaError.Types.INVALID_DATA, "Request already authenticated as a vendor.")
  }

  const vendorData = req.validatedBody

  const { result } = await createVendorWorkflow(req.scope).run({
    input: {
      ...vendorData,
      authIdentityId: req.auth_context.auth_identity_id,
    } as CreateVendorWorkflowInput,
  })

  res.json({
    vendor: result.vendor,
  })
}
