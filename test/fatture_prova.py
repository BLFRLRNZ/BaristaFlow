"""Fatture elettroniche di prova (FatturaPA) e buste firmate .p7m, per le prove che leggono le fatture."""
from xml.sax.saxutils import escape

def fattura(numero, data, nome, piva, righe, tipo="TD01", ddt=(), sempl=False):
    linee = []
    for i, r in enumerate(righe, 1):
        x = [f"<NumeroLinea>{i}</NumeroLinea>"]
        if r.get("tipoCP"): x.append(f"<TipoCessionePrestazione>{r['tipoCP']}</TipoCessionePrestazione>")
        if r.get("codice"): x.append(f"<CodiceArticolo><CodiceTipo>INTERNO</CodiceTipo><CodiceValore>{r['codice']}</CodiceValore></CodiceArticolo>")
        x.append(f"<Descrizione>{escape(r['descr'])}</Descrizione>")
        if r.get("qta") is not None: x.append(f"<Quantita>{r['qta']:.2f}</Quantita>")
        if r.get("um"): x.append(f"<UnitaMisura>{r['um']}</UnitaMisura>")
        x.append(f"<PrezzoUnitario>{r['prezzo']:.6f}</PrezzoUnitario><PrezzoTotale>{r['totale']:.2f}</PrezzoTotale><AliquotaIVA>4.00</AliquotaIVA>")
        if r.get("lotto"): x.append(f"<AltriDatiGestionali><TipoDato>LOTTO</TipoDato><RiferimentoTesto>{r['lotto']}</RiferimentoTesto></AltriDatiGestionali>")
        if r.get("scad"): x.append(f"<AltriDatiGestionali><TipoDato>SCADENZA</TipoDato><RiferimentoData>{r['scad']}</RiferimentoData></AltriDatiGestionali>")
        linee.append("<DettaglioLinee>" + "".join(x) + "</DettaglioLinee>")
    tot = sum(r["totale"] for r in righe)
    dd = "".join(f"<DatiDDT><NumeroDDT>{n}</NumeroDDT><DataDDT>{d}</DataDDT></DatiDDT>" for n, d in ddt)
    return f"""<?xml version="1.0" encoding="UTF-8"?>
<p:FatturaElettronica versione="FPR12" xmlns:ds="http://www.w3.org/2000/09/xmldsig#" xmlns:p="http://ivaservizi.agenziaentrate.gov.it/docs/xsd/fatture/v1.2" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">
<FatturaElettronicaHeader>
<DatiTrasmissione><IdTrasmittente><IdPaese>IT</IdPaese><IdCodice>{piva}</IdCodice></IdTrasmittente><ProgressivoInvio>0001</ProgressivoInvio><FormatoTrasmissione>FPR12</FormatoTrasmissione><CodiceDestinatario>0000000</CodiceDestinatario></DatiTrasmissione>
<CedentePrestatore><DatiAnagrafici><IdFiscaleIVA><IdPaese>IT</IdPaese><IdCodice>{piva}</IdCodice></IdFiscaleIVA><Anagrafica><Denominazione>{escape(nome)}</Denominazione></Anagrafica><RegimeFiscale>RF01</RegimeFiscale></DatiAnagrafici>
<Sede><Indirizzo>Via dei Mulini</Indirizzo><NumeroCivico>4</NumeroCivico><CAP>89022</CAP><Comune>Cittanova</Comune><Provincia>RC</Provincia><Nazione>IT</Nazione></Sede><Contatti><Email>ordini@esempio.example</Email></Contatti></CedentePrestatore>
<CessionarioCommittente><DatiAnagrafici><IdFiscaleIVA><IdPaese>IT</IdPaese><IdCodice>01234567890</IdCodice></IdFiscaleIVA><Anagrafica><Denominazione>Bar di prova</Denominazione></Anagrafica></DatiAnagrafici><Sede><Indirizzo>Via Roma 1</Indirizzo><CAP>89022</CAP><Comune>Cittanova</Comune><Nazione>IT</Nazione></Sede></CessionarioCommittente>
</FatturaElettronicaHeader>
<FatturaElettronicaBody>
<DatiGenerali><DatiGeneraliDocumento><TipoDocumento>{tipo}</TipoDocumento><Divisa>EUR</Divisa><Data>{data}</Data><Numero>{numero}</Numero><ImportoTotaleDocumento>{tot * 1.04:.2f}</ImportoTotaleDocumento></DatiGeneraliDocumento>{dd}</DatiGenerali>
<DatiBeniServizi>{''.join(linee)}<DatiRiepilogo><AliquotaIVA>4.00</AliquotaIVA><ImponibileImporto>{tot:.2f}</ImponibileImporto><Imposta>{tot * .04:.2f}</Imposta><EsigibilitaIVA>I</EsigibilitaIVA></DatiRiepilogo></DatiBeniServizi>
</FatturaElettronicaBody>
</p:FatturaElettronica>""".encode("utf-8")

def tlv(tag, c):
    n = len(c)
    ln = bytes([n]) if n < 128 else bytes([0x80 | ((n.bit_length() + 7) // 8)]) + n.to_bytes((n.bit_length() + 7) // 8, "big")
    return bytes([tag]) + ln + c
OID_SIGNED, OID_DATA = bytes.fromhex("06092a864886f70d010702"), bytes.fromhex("06092a864886f70d010701")
CERT = tlv(0xA0, tlv(0x30, tlv(0x30, tlv(0x02, b"\x05") + tlv(0x04, b"\x30\x03\x01\x01\xff") + tlv(0x0c, b"Firma di prova"))))
SIGNER = tlv(0x31, tlv(0x30, tlv(0x02, b"\x01") + tlv(0x04, b"\x00" * 32)))
def p7m_der(xml):   # busta CAdES come quelle firmate: contenuto, certificato, firmatario
    encap = tlv(0x30, OID_DATA + tlv(0xA0, tlv(0x04, xml)))
    return tlv(0x30, OID_SIGNED + tlv(0xA0, tlv(0x30, tlv(0x02, b"\x01") + tlv(0x31, tlv(0x30, bytes.fromhex("0609608648016503040201"))) + encap + CERT + SIGNER)))
def p7m_ber(xml, chunk=700):   # lunghezze indefinite e contenuto a pezzi
    parts = b"".join(tlv(0x04, xml[i:i + chunk]) for i in range(0, len(xml), chunk))
    encap = b"\x30\x80" + OID_DATA + b"\xa0\x80" + b"\x24\x80" + parts + b"\x00\x00" + b"\x00\x00" + b"\x00\x00"
    return b"\x30\x80" + OID_SIGNED + b"\xa0\x80" + b"\x30\x80" + tlv(0x02, b"\x01") + tlv(0x31, b"") + encap + CERT + SIGNER + b"\x00\x00" + b"\x00\x00" + b"\x00\x00"

