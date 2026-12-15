import type { Metadata } from "next"
import { LegalLayout } from "@/components/legal/LegalLayout"

export const metadata: Metadata = {
  title: "Terms of Service — Plagiacheck",
  description:
    "The terms that govern your use of Plagiacheck's writing, study, conversion, image and voice tools.",
}

export default function Terms() {
  return (
    <LegalLayout
      title="Terms of Service"
      updated="August 2026"
      current="terms"
      summary="The terms that govern your use of Plagiacheck's writing, study, conversion, image and voice tools."
    >
        <p>
          Welcome to Plagiacheck (&ldquo;we,&rdquo; &ldquo;our,&rdquo; or &ldquo;us&rdquo;). By using our website and services (the &ldquo;Service&rdquo;), you agree to these Terms of Service (&ldquo;Terms&rdquo;). Please read them carefully before accessing or using our Service.
        </p>

        <h2>1. Acceptance of Terms</h2>
        <p>
          By accessing or using the Service, you agree to comply with and be bound by these Terms and our Privacy Policy, which is incorporated by reference. If you do not agree with these Terms, you must not use the Service.
        </p>

        <h2>2. Eligibility</h2>
        <p>
          To use our Service, you must be at least 18 years old and have the legal capacity to form a binding contract. If you are using the Service on behalf of an organization or entity, you represent that you have the authority to bind that organization to these Terms.
        </p>

        <h2>3. Account Registration and Security</h2>
        <p>
          To access certain features of the Service, you may be required to create an account. You agree to provide accurate, current, and complete information and to keep your account information updated. You are responsible for maintaining the confidentiality of your login credentials and for all activities that occur under your account.
        </p>

        <h2>4. Use of the Service</h2>
        <p>
          You may use the Service solely for personal, non-commercial purposes in accordance with these Terms. You agree not to:
        </p>
        <ul>
          <li>Violate any applicable law or regulation.</li>
          <li>Use the Service for any unlawful or prohibited purpose.</li>
          <li>Interfere with or disrupt the functionality of the Service.</li>
          <li>Attempt to access any data or systems without authorization.</li>
        </ul>

        <h2>5. Subscription and Payment</h2>
        <p>
          Some features of the Service may require a subscription or one-time payment. By subscribing or purchasing access, you agree to pay the fees associated with your selected plan. All fees are non-refundable, except as otherwise provided in these Terms.
        </p>
        <p>
          You authorize us to charge your chosen payment method for recurring fees, as applicable. If you cancel your subscription, you will retain access to the Service until the end of the current billing period, but you will not be refunded.
        </p>

        <h2>6. Plagiarism Checking Service</h2>
        <p>
          Our Service includes a plagiarism checking tool that allows users to analyze text for potential instances of plagiarism. You acknowledge that while we strive to provide accurate results, the tool&apos;s accuracy may vary and is not guaranteed.
        </p>
        <p>
          You are solely responsible for ensuring that your use of the plagiarism checker complies with all applicable laws, including intellectual property laws.
        </p>

        <h2>7. Intellectual Property</h2>
        <p>
          We retain all rights, title, and interest in and to the Service, including all associated intellectual property rights. Except for the limited right to use the Service as described in these Terms, you do not acquire any rights to the Service or its content.
        </p>
        <p>
          You grant us a non-exclusive, royalty-free license to use any content you upload to the Service solely for the purpose of providing the Service.
        </p>

        <h2>8. User Content</h2>
        <p>
          You are responsible for all content that you upload, submit, or otherwise make available via the Service. You retain ownership of your content, but by using the Service, you grant us a license to store, process, and display your content as necessary to provide the Service.
        </p>
        <p>
          You represent and warrant that your content does not infringe on the rights of any third party and complies with all applicable laws.
        </p>

        <h2>9. Termination</h2>
        <p>
          We may suspend or terminate your access to the Service at any time for any reason, including if you violate these Terms. Upon termination, all licenses granted to you under these Terms will immediately end, and you must cease all use of the Service.
        </p>

        <h2>10. Disclaimers and Limitations of Liability</h2>
        <p>
          The Service is provided &ldquo;as is&rdquo; and &ldquo;as available.&rdquo; We do not warrant that the Service will be error-free, uninterrupted, or secure. To the maximum extent permitted by law, we disclaim all warranties, express or implied, regarding the Service.
        </p>
        <p>
          Our liability is limited to the maximum extent permitted by law. In no event shall we be liable for any indirect, incidental, or consequential damages arising from your use of the Service.
        </p>

        <h2>11. Indemnification</h2>
        <p>
          You agree to indemnify and hold harmless Plagiacheck, its affiliates, employees, and agents from any claims, damages, or losses arising out of your use of the Service, including any violation of these Terms or infringement of third-party rights.
        </p>

        <h2>12. Privacy Policy</h2>
        <p>
          Our Privacy Policy governs the collection and use of your personal information. By using the Service, you consent to the practices described in our Privacy Policy.
        </p>

        <h2>13. Changes to These Terms</h2>
        <p>
          We reserve the right to modify these Terms at any time. Any changes will be posted on this page with an updated &ldquo;Last Updated&rdquo; date. Your continued use of the Service after any such changes constitutes your acceptance of the revised Terms.
        </p>

        <h2>14. Governing Law</h2>
        <p>
          These Terms are governed by the laws of the State of Singapore, without regard to its conflict of law principles. Any disputes related to these Terms will be resolved in the competent courts of Singapore.
        </p>

        <h2>15. Miscellaneous</h2>
        <p>
          <strong>Entire Agreement:</strong> These Terms, together with our Privacy Policy, constitute the entire agreement between you and Plagiacheck regarding the Service.
        </p>
        <p>
          <strong>Severability:</strong> If any provision of these Terms is found to be invalid or unenforceable, the remaining provisions will continue in full force and effect.
        </p>
        <p>
          <strong>Waiver:</strong> Our failure to enforce any right or provision of these Terms will not be deemed a waiver of those rights.
        </p>

        <h2>16. Contact Us</h2>
        <p>
          If you have any questions or concerns regarding these Terms, please contact us at:
        </p>
        <p>
          Plagiacheck<br />
          plagiacheck@gmail.com
        </p>
    </LegalLayout>
  )
}
