export default function OperatorContact() {
  const name = process.env.BOND_OPERATOR_NAME;
  const address = process.env.BOND_OPERATOR_ADDRESS;
  const representative = process.env.BOND_OPERATOR_REPRESENTATIVE;
  const email = process.env.BOND_CONTACT_EMAIL;
  return <section>
    <h2>運営者・問い合わせ窓口</h2>
    {name && <p>{name}</p>}{address && <p>{address}</p>}{representative && <p>代表者　{representative}</p>}
    {email && <p><a href={`mailto:${email}`}>{email}</a></p>}
    {(!name || !address || !email) && <p>公開準備中の草案です。運営者情報と問い合わせ窓口を確定後に掲示します。</p>}
  </section>;
}
