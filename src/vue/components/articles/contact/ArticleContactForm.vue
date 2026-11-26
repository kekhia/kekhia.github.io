<template>
    <Article class="article-contact-form"
             :model="model">
        <form id="contact-form"
              ref="form"
              @submit="_onFormSubmit">
            <ArticleContactFormFields v-if="shouldDisplayFormFields"
                                      :error-message="errorMessage"
                                      @input="_onInput"/>
            <div
                v-if="shouldDisplayFormFields"
                ref="captchaContainer"
                class="contact-turnstile">
            </div>
            <ArticleContactFormThankYou v-else
                                        :title="safeLocalize(model.locales, 'contact_thank_you')"
                                        :description="safeLocalize(model.locales, 'contact_thank_you_description')"
                                        :info="safeLocalize(model.locales, 'contact_thank_you_reply').replaceAll('{email}', email || '')"
                                        @reset="_onFormReset"/>
        </form>
    </Article>
</template>

<script setup>
import {computed, inject, onMounted, ref, nextTick, watch} from "vue"
import {useEmails} from "/src/composables/emails.js"
import {useUtils} from "/src/composables/utils.js"
import Article from "/src/vue/components/articles/base/Article.vue"
import ArticleContactFormFields from "/src/vue/components/articles/contact/ArticleContactFormFields.vue"
import ArticleContactFormThankYou from "/src/vue/components/articles/contact/ArticleContactFormThankYou.vue"

const emails = useEmails()
const utils = useUtils()

const turnstileToken = ref(null)
const captchaContainer = ref(null)

const siteKey = import.meta.env.VITE_TURNSTILE_SITE_KEY

let captchaWidgetId = null

const props = defineProps({
    /** @type {Article} **/
    model: {
        type: Object,
        required: true
    }
})

/** @type {Function} */
const setSpinnerEnabled = inject("setSpinnerEnabled")

/** @type {Function} */
const localize = inject("localize")

/** @type {Function} */
const localizeFromStrings = inject("localizeFromStrings")

/** @type {Function} */
const scrollToTopOfCurrentSection = inject("scrollToTopOfCurrentSection")

const name = ref("")
const email = ref("")
const subject = ref("")
const message = ref("")
const apiResponse = ref(null)
const validationError = ref(null)

const shouldDisplayFormFields = computed(() => {
    return !apiResponse.value || !apiResponse.value.success
})

const errorMessage = computed(() => {
    if(apiResponse.value && !apiResponse.value.success)
        return localizeFromStrings("error_sending_message")

    if(validationError.value)
        return localizeFromStrings(validationError.value)

    return null
})

onMounted(async () => {
    await nextTick()
    await _renderTurnstile()
})

const _onInput = (field, value) => {
    switch (field) {
        case "name": name.value = value; break
        case "email": email.value = value; break
        case "subject": subject.value = value; break
        case "message": message.value = value; break
    }
}

const _onFormSubmit = async (e) => {
    e.preventDefault && e.preventDefault()

    _validate()
    if (validationError.value) {
        if (scrollToTopOfCurrentSection) {
            scrollToTopOfCurrentSection()
        }
        return
    }

    await _submit()
}

const _onFormReset = () => {
    name.value = ""
    email.value = ""
    subject.value = ""
    message.value = ""
    apiResponse.value = null
    validationError.value = null
    _resetTurnstile()
}

const _validate = () => {
    validationError.value = null

    if (!name.value.trim() || !email.value.trim() ||
        !subject.value.trim() || !message.value.trim()) {
        validationError.value = "error_fill_all_fields"
        return
    }

    if (!utils.isValidEmail(email.value)) {
        validationError.value = "error_invalid_email"
        return
    }

    if (!turnstileToken.value) {
        validationError.value = "error_recaptcha_required"
        return
    }
}


const _submit = async () => {
    setSpinnerEnabled && setSpinnerEnabled(
        true,
        localizeFromStrings("sending_message")
    )

    try {
        const success = await emails.sendContact(
            name.value,
            email.value,
            subject.value,
            message.value,
            turnstileToken.value
        )

        apiResponse.value = { success }

        if (!success) {
            _resetTurnstile()

            await nextTick()
            await _renderTurnstile()
        }
        if (scrollToTopOfCurrentSection) {
            scrollToTopOfCurrentSection()
        }

    } catch (error) {
        console.error("Contact submission error:", error)
        apiResponse.value = { success: false }

        _resetTurnstile()

        await nextTick()
        await _renderTurnstile()

    } finally {
        setSpinnerEnabled && setSpinnerEnabled(false)
    }
}

watch(shouldDisplayFormFields, async (visible) => {
    _resetTurnstile()

    if (visible) {
        await nextTick()
        await _renderTurnstile()
    } else {
        turnstileToken.value = null
    }
})

let turnstileScriptLoaded = false

const _loadTurnstile = () => {
    return new Promise((resolve, reject) => {
        if (turnstileScriptLoaded) {
            resolve()
            return
        }

        if (typeof window.turnstile?.render === "function") {
            resolve()
            return
        }

        const existingScript = document.querySelector(
            'script[src*="turnstile/v0/api.js"]'
        )

        const onLoad = () => {
            if (typeof window.turnstile?.render === "function") {
                resolve()
            } else {
                reject(new Error("Turnstile API unavailable"))
            }
        }

        if (existingScript) {
            existingScript.addEventListener("load", onLoad, { once: true })
            existingScript.addEventListener("error", reject, { once: true })
            return
        }

        const script = document.createElement("script")

        script.src =
            "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit"

        script.async = true
        script.defer = true
        script.onload = onLoad
        script.onerror = reject

        document.head.appendChild(script)

        script.onload = () => {
            turnstileScriptLoaded = true
            onLoad()
        }
    })
}

const _renderTurnstile = async () => {
    if (!siteKey || !captchaContainer.value)
        return

    try {
        await _loadTurnstile()

        if (captchaWidgetId !== null || !captchaContainer.value)
            return

        captchaWidgetId = window.turnstile.render(
            captchaContainer.value,
            {
                sitekey: siteKey,

                callback: (token) => {
                    turnstileToken.value = token
                },

                "expired-callback": () => {
                    turnstileToken.value = null
                },

                "error-callback": () => {
                    turnstileToken.value = null
                }
            }
        )

    } catch (error) {
        console.error("Turnstile initialization error:", error)
    }
}

const _resetTurnstile = () => {
    turnstileToken.value = null

    if (captchaWidgetId !== null && window.turnstile) {
        try {
            window.turnstile.remove(captchaWidgetId)
        } catch (e) {
            console.warn("Turnstile remove error:", e)
        }
    }

    captchaWidgetId = null
}

const safeLocalize = (locales, key, fallback = '') => {
    return localize ? (localize(locales, key) || fallback) : fallback
}
</script>

<style lang="scss" scoped>
@import "/src/scss/_theming.scss";

#contact-form {
    display: flex;
    width: 100%;
}

.contact-recaptcha {
    display: flex;
    justify-content: flex-start;
    margin: 20px 0;
}

.contact-turnstile {
    display: flex;
    justify-content: flex-start;
    margin: 20px 0;
}
</style>