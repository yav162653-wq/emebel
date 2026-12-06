export interface Review {
  id: number;
  productId: number;
  userId: number;
  rating: number;
  body: string | null;
  createdAt: Date;
}

export interface ReviewUser {
  id: number;
  name: string;
  username: string | null;
}

export interface ReviewProduct {
  id: number;
  name: string;
}

export interface ReviewWithUser extends Review {
  user: ReviewUser;
}

export interface ReviewWithUserProduct extends ReviewWithUser {
  product: ReviewProduct;
}

export interface ReviewSummary {
  count: number;
  average: number;
}

export interface ReviewSummaryAggregate {
  count: number;
  average: number | null;
}

export interface ReviewListResult {
  items: ReviewWithUser[];
  total: number;
  page: number;
  pageSize: number;
}
