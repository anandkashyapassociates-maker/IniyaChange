import React from 'react';
import { useParams } from 'react-router-dom';
import SellingProductForm from './SellingProductForm';

export default function SellingProductEditPage() {
  const { id } = useParams();
  return <SellingProductForm mode="edit" productId={id} />;
}
