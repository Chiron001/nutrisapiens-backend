import { createWorkflow, WorkflowResponse } from "@medusajs/framework/workflows-sdk"
import createSubscriberStep from "./steps/create-subscriber"

export type SubscribeToNewsletterWorkflowInput = {
  email: string
}

const subscribeToNewsletterWorkflow = createWorkflow(
  "subscribe-to-newsletter",
  function (input: SubscribeToNewsletterWorkflowInput) {
    const subscriber = createSubscriberStep(input)

    return new WorkflowResponse(subscriber)
  }
)

export default subscribeToNewsletterWorkflow
