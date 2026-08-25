import { createStep, StepResponse } from "@medusajs/framework/workflows-sdk"
import { NEWSLETTER_MODULE } from "../../../../modules/newsletter"
import NewsletterModuleService from "../../../../modules/newsletter/service"

type CreateSubscriberStepInput = {
  email: string
}

const createSubscriberStep = createStep(
  "create-subscriber",
  async ({ email }: CreateSubscriberStepInput, { container }) => {
    const newsletterModuleService: NewsletterModuleService =
      container.resolve(NEWSLETTER_MODULE)

    const [existing] = await newsletterModuleService.listNewsletterSubscribers({
      email,
    })

    if (existing) {
      return new StepResponse(existing, null)
    }

    const subscriber = await newsletterModuleService.createNewsletterSubscribers({
      email,
    })

    return new StepResponse(subscriber, subscriber.id)
  },
  async (subscriberId, { container }) => {
    if (!subscriberId) {
      return
    }

    const newsletterModuleService: NewsletterModuleService =
      container.resolve(NEWSLETTER_MODULE)

    await newsletterModuleService.deleteNewsletterSubscribers(subscriberId)
  }
)

export default createSubscriberStep
