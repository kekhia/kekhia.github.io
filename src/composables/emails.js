
export const useEmails = () => {
    const sendContact = async (
        name,
        email,
        subject,
        message,
        captchaToken
    ) => {
        try {
            const response = await fetch(
                import.meta.env.VITE_CONTACT_API_URL,
                {
                    method: "POST",
                    headers: {
                        "Content-Type": "application/json"
                    },
                    body: JSON.stringify({
                        name,
                        email,
                        subject,
                        message,
                        captchaToken,
                        website: ""
                    })
                }
            )

            const result = await response.json()

            return response.ok && result.success === true

        } catch (error) {
            console.error("Contact submission error:", error)
            return false
        }
    }

    return {
        sendContact
    }
}
    